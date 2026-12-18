/**
 * RAG 오프라인 평가 (T4.2·T4.3 완료 기준, 04_TRD 7절 "RAG 오프라인 평가"). 수동 실행 전용 — CI·워크플로에서 부르지 않는다.
 *
 * 고정 질문(e2e/fixtures/rag-eval-questions.json)을 /api/rag와 같은 흐름(runRag: 임베딩 → search_chunks → 답변 →
 * 인용 검증 → 근거 대조 → 1회 재시도 → 폐기 → 대체 모델)으로 돌려 다음을 보고한다:
 *   인용 유효율(모델 출력 중 인용 검증 통과), 근거 대조 통과율(인용 통과분 중), 최종 답변·"확인되지 않음"·폐기·장애 비율,
 *   기대와 맞은 비율(answer 질문은 답, not_found 질문은 확인되지 않음), 지연(p50·p95·최대), 평균 호출 수.
 * 라우트와 다른 점: 일일 한도(rag_use)·답변 캐시(rag_cache)를 쓰지 않는다 → 학습자 한도·캐시에 흔적을 남기지 않는다.
 *
 * 실행 (저장소 루트):
 *   node --import ./scripts/ts-alias-hooks.mjs scripts/rag_eval.ts            키가 없으면 계획만 출력(드라이)
 *   node --import ./scripts/ts-alias-hooks.mjs scripts/rag_eval.ts --dry      항상 계획만 출력
 *   … scripts/rag_eval.ts --verbose --json tmp/rag-eval.json                   답변 문장·문제 출력, 결과 JSON 저장
 * 환경변수 (셸에만, 커밋 금지):
 *   OPENROUTER_API_KEY, RAG_MODEL, (선택) RAG_FALLBACK_MODEL                    — 라우트와 같은 이름
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY(또는 _ANON_KEY)
 *   로그인 둘 중 하나: RAG_EVAL_EMAIL + RAG_EVAL_PASSWORD, 또는 RAG_EVAL_ACCESS_TOKEN(브라우저 로그인 세션의 access_token, 1시간 유효)
 * 서비스 롤 키는 쓰지 않는다: 학습자와 같은 RLS(게시된 사건의 청크만)로 찾아야 실제 답과 같다.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { openAICompatibleEmbedder } from "@/adapters/embedder/openaiCompatible";
import { ragAiEnv } from "@/adapters/llm/env";
import { openAICompatibleGenerator } from "@/adapters/llm/openaiCompatible";
import { checkAnswer, numberSources, ragEventLabel, RAG_MAX_SOURCES, type RagSource } from "@/domain/rag";
import { groundingProblems } from "@/domain/ragGrounding";
import { err, ok } from "@/domain/result";
import { runRag } from "@/features/rag/runRag";
import type { ChunkSearcher, FoundChunk } from "@/ports/chunkSearch";
import type { TextGenerator } from "@/ports/llm";

const QUESTIONS_FILE = new URL("../e2e/fixtures/rag-eval-questions.json", import.meta.url);
/** OpenRouter 무료 한도(분당 20회) 안: 질문 하나가 최대 임베딩 1 + 답변 4(재시도·대체 포함) */
const PAUSE_MS = 15_000;

interface EvalQuestion {
  id: string;
  expect: "answer" | "not_found";
  question: string;
}
interface QuestionSet {
  eventFolder: string;
  questions: EvalQuestion[];
}

interface Attempt {
  model: string;
  citationOk: boolean;
  groundingOk: boolean;
  problems: string[];
}
interface Row {
  id: string;
  expect: EvalQuestion["expect"];
  outcome: "answer" | "not_found" | "discarded" | "error";
  errorCode?: string;
  matched: boolean;
  latencyMs: number;
  sourceCount: number;
  keywordOnly: boolean | null;
  attempts: Attempt[];
  sentences?: string[];
}

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function loadQuestions(): QuestionSet {
  const set = JSON.parse(readFileSync(QUESTIONS_FILE, "utf8")) as QuestionSet;
  const folder = option("--event") ?? set.eventFolder;
  return { eventFolder: folder, questions: set.questions };
}

function envStatus() {
  const e = process.env;
  const supabaseUrl = e.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = (e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? e.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  const login = e.RAG_EVAL_ACCESS_TOKEN?.trim()
    ? ({ kind: "token", token: e.RAG_EVAL_ACCESS_TOKEN.trim() } as const)
    : e.RAG_EVAL_EMAIL?.trim() && e.RAG_EVAL_PASSWORD
      ? ({ kind: "password", email: e.RAG_EVAL_EMAIL.trim(), password: e.RAG_EVAL_PASSWORD } as const)
      : null;
  const missing: string[] = [];
  if (!e.OPENROUTER_API_KEY?.trim()) missing.push("OPENROUTER_API_KEY");
  if (!e.RAG_MODEL?.trim()) missing.push("RAG_MODEL");
  if (!supabaseUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!supabaseKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (또는 NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  if (!login) missing.push("RAG_EVAL_EMAIL+RAG_EVAL_PASSWORD 또는 RAG_EVAL_ACCESS_TOKEN");
  return { supabaseUrl, supabaseKey, login, missing };
}

function printPlan(set: QuestionSet, missing: string[]) {
  console.log("RAG 오프라인 평가 — 계획 (드라이: 모델·DB를 부르지 않음)");
  console.log(`- 사건: ${set.eventFolder} (사건 우선 검색, 다른 사건도 근거가 될 수 있음)`);
  console.log(`- 질문 ${set.questions.length}개: 답 ${set.questions.filter((q) => q.expect === "answer").length} · 확인되지 않음 기대 ${set.questions.filter((q) => q.expect === "not_found").length}`);
  for (const q of set.questions) console.log(`  ${q.id} [${q.expect}] ${q.question}`);
  console.log("- 흐름: runRag (임베딩 → search_chunks(학습자 RLS) → 답변 → 인용 검증 → 근거 대조 → 1회 재시도 → 폐기 → 대체 모델)");
  console.log("- 한도(rag_use)·캐시(rag_cache)는 쓰지 않음, 질문 사이 15초 쉼");
  console.log(`- 지표: 인용 유효율, 근거 대조 통과율, 답변·확인되지 않음·폐기·장애 비율, 기대 일치율, 지연 p50·p95·최대, 평균 호출 수`);
  if (missing.length > 0) console.log(`- 실제 실행에 필요한 환경변수(없음): ${missing.join(", ")}`);
}

async function signIn(url: string, key: string, login: NonNullable<ReturnType<typeof envStatus>["login"]>): Promise<SupabaseClient> {
  const auth = { persistSession: false, autoRefreshToken: false };
  if (login.kind === "token") {
    return createClient(url, key, { auth, global: { headers: { Authorization: `Bearer ${login.token}` } } });
  }
  const db = createClient(url, key, { auth });
  const { error } = await db.auth.signInWithPassword({ email: login.email, password: login.password });
  if (error) throw new Error(`로그인 실패: ${error.message}`);
  return db;
}

/** search_chunks 한 행 → 근거 (adapters/supabase/chunkSearch.ts의 toFoundChunk와 같은 규칙. 그 파일은 next/server를 불러 여기서 못 쓴다) */
function toChunk(row: Record<string, unknown>): FoundChunk | null {
  const kind = row.document_kind;
  if (kind !== "investigation" && kind !== "grade") return null;
  if (typeof row.page !== "number" || typeof row.content !== "string" || row.content.trim() === "") return null;
  const s = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
  const [eventId, eventFolder, eventDate, unit] = [s(row.event_id), s(row.event_folder), s(row.event_date), s(row.event_unit)];
  if (!eventId || !eventFolder || !eventDate || !unit) return null;
  return {
    eventId,
    eventFolder,
    eventLabel: ragEventLabel(eventDate, unit),
    documentKind: kind,
    page: row.page,
    section: typeof row.section === "string" ? row.section : null,
    content: row.content,
  };
}

function searcherFor(db: SupabaseClient, seen: { sources: RagSource[] }): ChunkSearcher {
  return {
    async search(req) {
      const { data, error } = await db.rpc("search_chunks", {
        p_query: req.query,
        p_embedding: req.embedding ? `[${req.embedding.join(",")}]` : null,
        p_event_id: req.eventId ?? null,
        p_limit: req.limit ?? RAG_MAX_SOURCES,
      });
      if (error) return err("unavailable", `search_chunks 실패: ${error.message}`);
      const chunks = (Array.isArray(data) ? data : []).map(toChunk).filter((c): c is FoundChunk => c !== null);
      seen.sources = numberSources(chunks);
      return ok(chunks);
    },
  };
}

/** 모델 출력마다 인용 검증·근거 대조 결과를 기록한다 (runRag는 최종 결과만 돌려주므로) */
function recording(gen: TextGenerator, seen: { sources: RagSource[] }, log: Attempt[]): TextGenerator {
  return {
    async generate(req) {
      const r = await gen.generate(req);
      if (r.ok) {
        const c = checkAnswer(r.value.text, seen.sources);
        const g = c.ok ? groundingProblems(c.answer, seen.sources) : [];
        log.push({ model: r.value.model, citationOk: c.ok, groundingOk: c.ok && g.length === 0, problems: c.ok ? g : c.problems });
      }
      return r;
    },
  };
}

const pct = (n: number, d: number) => (d === 0 ? "-" : `${((n / d) * 100).toFixed(0)}% (${n}/${d})`);
function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
}

async function main() {
  const set = loadQuestions();
  const env = envStatus();
  if (process.env.CI) {
    console.log("CI에서는 실행하지 않습니다 (수동 전용). 계획만 출력합니다.\n");
    printPlan(set, env.missing);
    return;
  }
  if (flag("--dry") || env.missing.length > 0) {
    printPlan(set, env.missing);
    return;
  }
  const ai = ragAiEnv()!;
  const db = await signIn(env.supabaseUrl!, env.supabaseKey!, env.login!);
  const { data: ev, error: evError } = await db.from("events").select("id").eq("source_folder", set.eventFolder).maybeSingle();
  // DB에 닿지 않거나 세션이 틀리면 모델을 부르기 전에 멈춘다
  if (evError) throw new Error(`DB 확인 실패: ${evError.message}`);
  const eventId = typeof ev?.id === "string" ? ev.id : null;
  if (!eventId) console.log(`주의: 사건 ${set.eventFolder}을 찾지 못했습니다(미게시·권한 없음). 사건 우선 없이 검색합니다.`);

  const embedder = openAICompatibleEmbedder({ apiKey: ai.apiKey, model: ai.embeddingModel });
  const primary = openAICompatibleGenerator({ apiKey: ai.apiKey, model: ai.model });
  const fallback = ai.fallbackModel ? openAICompatibleGenerator({ apiKey: ai.apiKey, model: ai.fallbackModel }) : null;
  console.log(`모델 ${ai.model}${ai.fallbackModel ? ` (대체 ${ai.fallbackModel})` : ""} · 질문 ${set.questions.length}개\n`);

  const rows: Row[] = [];
  for (const [i, q] of set.questions.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, PAUSE_MS));
    const seen = { sources: [] as RagSource[] };
    const attempts: Attempt[] = [];
    const t0 = performance.now();
    const r = await runRag(
      {
        embedder,
        searcher: searcherFor(db, seen),
        generator: recording(primary, seen, attempts),
        fallbackGenerator: fallback ? recording(fallback, seen, attempts) : null,
      },
      { question: q.question, eventId },
    );
    const latencyMs = Math.round(performance.now() - t0);
    const outcome: Row["outcome"] = r.ok ? (r.value.answer.notFound ? "not_found" : "answer") : r.code === "bad_output" ? "discarded" : "error";
    const row: Row = {
      id: q.id,
      expect: q.expect,
      outcome,
      errorCode: r.ok ? undefined : r.code,
      matched: outcome === q.expect,
      latencyMs,
      sourceCount: seen.sources.length,
      keywordOnly: r.ok ? r.value.keywordOnly : null,
      attempts,
      sentences: r.ok ? r.value.answer.sentences.map((s) => `${s.text} ${s.citations.map((c) => `[${c.n}]`).join("")}`) : undefined,
    };
    rows.push(row);
    // 검색이 안 되면(함수 미적용·세션 만료) 남은 질문도 같으므로 멈춘다
    if (!r.ok && r.code === "unavailable" && attempts.length === 0) {
      console.log(`${q.id} 검색 실패로 중단합니다: ${r.message}`);
      break;
    }
    console.log(`${q.id} ${row.matched ? "OK " : "XX "} 기대 ${q.expect} → ${outcome}${row.errorCode ? `(${row.errorCode})` : ""} · ${latencyMs}ms · 근거 ${row.sourceCount} · 호출 ${attempts.length}`);
    if (flag("--verbose")) {
      for (const s of row.sentences ?? []) console.log(`    · ${s}`);
      for (const a of attempts) for (const p of a.problems) console.log(`    ! ${p}`);
    }
  }

  const all = rows.flatMap((r) => r.attempts);
  const cited = all.filter((a) => a.citationOk);
  const lat = rows.map((r) => r.latencyMs);
  const count = (o: Row["outcome"]) => rows.filter((r) => r.outcome === o).length;
  const summary = {
    model: ai.model,
    fallbackModel: ai.fallbackModel,
    event: set.eventFolder,
    questions: rows.length,
    citationValidRate: pct(cited.length, all.length),
    groundingPassRate: pct(cited.filter((a) => a.groundingOk).length, cited.length),
    answered: pct(count("answer"), rows.length),
    notFound: pct(count("not_found"), rows.length),
    discarded: pct(count("discarded"), rows.length),
    errors: pct(count("error"), rows.length),
    expectedAnswerMatched: pct(rows.filter((r) => r.expect === "answer" && r.matched).length, rows.filter((r) => r.expect === "answer").length),
    expectedNotFoundMatched: pct(rows.filter((r) => r.expect === "not_found" && r.matched).length, rows.filter((r) => r.expect === "not_found").length),
    latencyMs: { p50: quantile(lat, 0.5), p95: quantile(lat, 0.95), max: Math.max(0, ...lat) },
    avgCalls: rows.length === 0 ? 0 : Number((all.length / rows.length).toFixed(2)),
  };
  console.log("\n요약");
  console.log(`  인용 유효율(모델 출력)   ${summary.citationValidRate}`);
  console.log(`  근거 대조 통과율         ${summary.groundingPassRate}`);
  console.log(`  답변 / 확인되지 않음     ${summary.answered} / ${summary.notFound}`);
  console.log(`  폐기 / 장애              ${summary.discarded} / ${summary.errors}`);
  console.log(`  기대 일치 (답 / 거절)    ${summary.expectedAnswerMatched} / ${summary.expectedNotFoundMatched}`);
  console.log(`  지연 p50·p95·최대        ${summary.latencyMs.p50} · ${summary.latencyMs.p95} · ${summary.latencyMs.max} ms`);
  console.log(`  질문당 모델 호출         ${summary.avgCalls}`);

  const out = option("--json");
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ ranAt: new Date().toISOString(), summary, rows }, null, 2));
    console.log(`\n결과 저장: ${out} (커밋하지 않는다)`);
  }
}

main().catch((e: unknown) => {
  // 키·응답 본문을 남기지 않도록 메시지만 출력한다
  console.error(`평가 실패: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
