import { tsImport } from 'tsx/esm/api'
import { workerData, parentPort } from 'node:worker_threads'
const { calendar } = await tsImport('../shared/calendar.ts', import.meta.url)
parentPort.postMessage((await calendar(workerData, 'moodle')).tasks)
