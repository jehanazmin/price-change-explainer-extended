// Native folder picker on the user's Windows PC (the server runs on the same PC in installed mode).
import { execFile } from 'node:child_process'
import { z } from 'zod'

const ps = `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.ShowNewFolderButton = $false; if ($d.ShowDialog((New-Object System.Windows.Forms.Form -Property @{TopMost=$true})) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }`
export default defineEventHandler(async (event) => {
  const b = z.object({ token: z.string().max(200) }).parse(await readBody(event))
  requireFirstRun(event, b.token)
  if (process.platform !== 'win32') return { path: '', message: 'Type the folder path.' }
  const path = await new Promise<string>(resolve => execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { timeout: 300_000, windowsHide: true }, (_e, out) => resolve(String(out || '').trim())))
  return { path }
})
