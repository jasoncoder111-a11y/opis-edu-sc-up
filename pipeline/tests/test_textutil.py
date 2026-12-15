"""원문 대조용 정규식 도구."""
from pipeline.textutil import quantities_in, time_sort_key, times_in, times_list


def test_기기번호_끝_숫자는_수치가_아니다() -> None:
    assert quantities_in("V22 개방 5분간 투시경 계통수 흐름 없음") == {"5분"}
    assert quantities_in("3221-V1 개방, 7314-PV71 개방") == set()
    assert quantities_in("총 16개 볼트 중 마지막 4개를 60도 이완") == {"16개", "4개"}
    assert quantities_in("수위 7,436 mm, 약 265.4kg, 결빙 3개소") == {"7436mm", "265.4kg", "3개소"}


def test_초까지_적힌_시각() -> None:
    assert times_in("20:55:50 원자로 정지, 4:00 확인") == {"20:55:50", "04:00"}
    assert times_list("20:44~20:55:50") == ["20:44", "20:55:50"]
    assert times_in("20:55:61") == set()  # 초가 60 이상이면 시각이 아니다
    assert times_in("1:2:33, :50, 2025.09.18") == set()
    assert time_sort_key("20:55:50") > time_sort_key("20:55") > time_sort_key("20:54:59")
    assert time_sort_key("20:55~21:00") == "20:55:00" and time_sort_key(None) == "00:00:00"
