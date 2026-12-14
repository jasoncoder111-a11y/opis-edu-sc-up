"""원문 대조용 정규식 도구."""
from pipeline.textutil import quantities_in


def test_기기번호_끝_숫자는_수치가_아니다() -> None:
    assert quantities_in("V22 개방 5분간 투시경 계통수 흐름 없음") == {"5분"}
    assert quantities_in("3221-V1 개방, 7314-PV71 개방") == set()
    assert quantities_in("총 16개 볼트 중 마지막 4개를 60도 이완") == {"16개", "4개"}
    assert quantities_in("수위 7,436 mm, 약 265.4kg, 결빙 3개소") == {"7436mm", "265.4kg", "3개소"}
