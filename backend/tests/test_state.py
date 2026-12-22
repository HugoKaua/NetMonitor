from netmonitor.probes import Result
from netmonitor.snmp import SnmpReading
from netmonitor.state import LiveState, Transition

OK = Result(True, 10)
FAIL = Result(False, error="Sem resposta")


def feed(state, *results, start=1000, step=10):
    return [state.apply(r, start + i * step, warn_ms=100) for i, r in enumerate(results)]


def test_single_loss_does_not_take_device_down():
    state = LiveState()
    assert feed(state, OK, FAIL, FAIL, OK) == [None] * 4
    assert state.status == "up"


def test_goes_down_on_third_failure_counting_from_the_first():
    state = LiveState()
    assert feed(state, OK, FAIL, FAIL, FAIL)[-1] is Transition.WENT_DOWN
    assert (state.status, state.since) == ("down", 1010)


def test_down_is_reported_once_and_recovery_on_first_success():
    state = LiveState()
    assert feed(state, FAIL, FAIL, FAIL, FAIL, OK) == [
        None, None, Transition.WENT_DOWN, None, Transition.RECOVERED,
    ]  # fmt: skip
    assert state.status == "up"


def test_high_latency_is_slow_not_down():
    state = LiveState()
    assert feed(state, Result(True, 250)) == [None]
    assert state.status == "slow"


def test_traffic_comes_from_counter_difference():
    state = LiveState()
    feed(state, *(Result(True, 1, snmp=SnmpReading(in_octets=o, out_octets=0)) for o in (1000, 13500)))
    assert state.in_bps == 10_000  # 12.500 bytes em 10 s


def test_counter_reset_does_not_create_fake_traffic():
    state = LiveState()
    feed(state, *(Result(True, 1, snmp=SnmpReading(in_octets=o, out_octets=0)) for o in (9000, 50)))
    assert state.in_bps is None
