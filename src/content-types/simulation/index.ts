import { validateScenario, type Scenario } from "@/domain/scenario";
import { getContentType, registerContentType, type ContentType } from "../registry";

export const simulationType: ContentType<Scenario> = {
  kind: "simulation",
  label: "시뮬레이션",
  validate: validateScenario,
  href: (s) => `/sim/${s.id}`,
};

if (!getContentType("simulation")) registerContentType(simulationType);
