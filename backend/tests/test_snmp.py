"""Conversa com um agente SNMP de verdade (mínimo), rodando em UDP local."""
import asyncio

import pytest
from pyasn1.codec.ber import decoder, encoder
from pysnmp.hlapi.v3arch.asyncio import SnmpEngine
from pysnmp.proto import api, rfc1905

from netmonitor import snmp

v2c = api.PROTOCOL_MODULES[api.SNMP_VERSION_2C]

MIB = {
    snmp.SYS_NAME: v2c.OctetString("sw-core"),
    snmp.SYS_UPTIME: v2c.TimeTicks(360000),
    f"{snmp.IF_HC_IN}.2": v2c.Counter64(5_000_000_000),
    f"{snmp.IF_HC_OUT}.2": v2c.Counter64(7),
    f"{snmp.SUPPLY_NAME}.1": v2c.OctetString("Toner preto"),
    f"{snmp.SUPPLY_MAX}.1": v2c.Integer32(8000),
    f"{snmp.SUPPLY_LEVEL}.1": v2c.Integer32(2000),
    f"{snmp.SUPPLY_NAME}.2": v2c.OctetString("Cilindro"),
    f"{snmp.SUPPLY_MAX}.2": v2c.Integer32(100),
    f"{snmp.SUPPLY_LEVEL}.2": v2c.Integer32(-2),
}


class Agent(asyncio.DatagramProtocol):
    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, addr):
        request, _ = decoder.decode(data, asn1Spec=v2c.Message())
        if str(v2c.apiMessage.get_community(request)) != "segredo":
            return  # como um equipamento real: community errada fica sem resposta
        response = v2c.apiMessage.get_response(request)
        asked = v2c.apiPDU.get_varbinds(v2c.apiMessage.get_pdu(request))
        binds = [(oid, MIB.get(str(oid), rfc1905.noSuchInstance)) for oid, _ in asked]
        v2c.apiPDU.set_varbinds(v2c.apiMessage.get_pdu(response), binds)
        self.transport.sendto(encoder.encode(response), addr)


@pytest.fixture
async def agent():
    loop = asyncio.get_running_loop()
    transport, _ = await loop.create_datagram_endpoint(Agent, local_addr=("127.0.0.1", 0))
    engine = SnmpEngine()
    yield engine, transport.get_extra_info("sockname")[1]
    engine.close_dispatcher()
    transport.close()


async def test_reads_name_uptime_and_64_bit_counters(agent):
    engine, port = agent
    reading = await snmp.read_device(engine, "127.0.0.1", "segredo", 2, printer=False, port=port)
    assert (reading.sys_name, reading.uptime_s) == ("sw-core", 3600)
    assert (reading.in_octets, reading.out_octets) == (5_000_000_000, 7)


async def test_reads_toner_and_skips_unknown_level(agent):
    engine, port = agent
    reading = await snmp.read_device(engine, "127.0.0.1", "segredo", None, printer=True, port=port)
    assert reading.supplies == [{"name": "Toner preto", "percent": 25}]
    assert reading.in_octets is None


async def test_wrong_community_is_no_answer(agent):
    engine, port = agent
    assert await snmp.snmp_get(engine, "127.0.0.1", "errada", [snmp.SYS_NAME], port, timeout=0.2) is None
