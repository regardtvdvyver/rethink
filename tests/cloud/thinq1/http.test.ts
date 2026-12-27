import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import express from 'express'
import { getDeviceMetadata, loadDeviceMetadata, routes } from '@/cloud/thinq1/http'
import type { Config } from '@/util/config'

const DEVICE_ID = '48552db0-1ab4-11e9-b4fb-7c1c4ec8cc53'
const AIRCON = { deviceType: '401', modelId: 'RAC_056905_WW', modelName: 'RAC_056905_WW' }

const http = express()
    .use(routes({} as Config))
    .listen(0, '127.0.0.1')
before(() => http.listening || once(http, 'listening'))

const dir = mkdtempSync(join(tmpdir(), 'rethink-'))
const file = join(dir, 'devices.json')
beforeEach(() => rmSync(file, { force: true }))

after(() => {
    http.closeAllConnections()
    http.close()
    rmSync(dir, { recursive: true })
})

async function introduce(modelName = AIRCON.modelName) {
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/lgehadm/api/Device/TotalDeviceInfoSvc`
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'x-lgedm-deviceid': DEVICE_ID, 'x-lgedm-devicetype': AIRCON.deviceType },
        body: `<lgedmRoot><modelName>${modelName}</modelName></lgedmRoot>`,
    })
    assert.equal(res.status, 200)
}

test('a device is still known after a restart', async () => {
    loadDeviceMetadata(file)
    assert.equal(getDeviceMetadata(DEVICE_ID), undefined)
    await introduce()

    loadDeviceMetadata(file)
    assert.deepEqual(getDeviceMetadata(DEVICE_ID), AIRCON)
})

test('the file is only written when something changes', async () => {
    loadDeviceMetadata(file)
    await introduce()
    rmSync(file)
    await introduce()
    assert.throws(() => readFileSync(file), { code: 'ENOENT' })
    await introduce('RAC_0B0001_WW')
    assert.equal(JSON.parse(readFileSync(file, 'utf-8'))[DEVICE_ID].modelName, 'RAC_0B0001_WW')
})

test('a damaged or unwritable file does not stop a device from being known', async () => {
    writeFileSync(file, '{"')
    loadDeviceMetadata(file)
    await introduce()
    assert.deepEqual(getDeviceMetadata(DEVICE_ID), AIRCON)

    loadDeviceMetadata(join(dir, 'missing', 'devices.json'))
    await introduce()
    assert.deepEqual(getDeviceMetadata(DEVICE_ID), AIRCON)
})
