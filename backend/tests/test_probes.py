import asyncio

import pytest

from netmonitor.probes import parse_ping, tcp


@pytest.mark.parametrize(
    "output, latency",
    [
        (b"64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=1.23 ms", 1.23),
        (b"Resposta de 10.0.0.1: bytes=32 tempo=4ms TTL=64", 4),
        (b"Resposta de 10.0.0.1: bytes=32 tempo<1ms TTL=128", 1),
    ],
)
def test_reads_ping_from_linux_and_windows(output, latency):
    result = parse_ping(output, 0)
    assert result.ok and result.latency_ms == latency


def test_windows_unreachable_with_exit_code_zero_is_a_failure():
    assert not parse_ping(b"Resposta de 10.0.0.5: Host de destino inacess\xa1vel.", 0).ok


async def test_tcp_open_and_closed_port():
    server = await asyncio.start_server(lambda r, w: w.close(), "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    assert (await tcp("127.0.0.1", port)).ok
    server.close()
    await server.wait_closed()
    closed = await tcp("127.0.0.1", port)
    assert not closed.ok and "recusou" in closed.error
