const {
app,
BrowserWindow,
session,
ipcMain,
globalShortcut
} = require("electron")
const path = require("path")
let mainWindow = null
let examLockdown = false
// ============================================================
// CAMERA / MEDIA PERMISSIONS
// ============================================================
function setupMediaPermissions() {
const defaultSession = session.defaultSession
defaultSession.setPermissionCheckHandler(
(webContents, permission, requestingOrigin, details) => {
if (permission === "media") {
return true
}
return false
}
)
defaultSession.setPermissionRequestHandler(
(webContents, permission, callback, details) => {
if (permission === "media") {
console.log("[CAMERA] Electron media permission requested")
console.log(
"[CAMERA] Media type:",
details?.mediaType || "unknown"
)
callback(true)
return
}
callback(false)
}
)
console.log("[CAMERA] Media permission handlers ENABLED")
}
// ============================================================
// EXAM LOCKDOWN
// ============================================================
function setExamLockdown(enabled) {
examLockdown = Boolean(enabled)
if (examLockdown) {
console.log("[SECURITY] Exam lockdown ENABLED")
if (mainWindow && !mainWindow.isDestroyed()) {
mainWindow.setFullScreen(true)
mainWindow.focus()
}
} else {
console.log("[SECURITY] Exam lockdown DISABLED")
if (mainWindow && !mainWindow.isDestroyed()) {
mainWindow.setFullScreen(false)
}
}
}
function registerExamShortcuts() {
const blockedShortcuts = [
"CommandOrControl+R",
"F5",
"CommandOrControl+L",
"CommandOrControl+W",
"CommandOrControl+Shift+I",
"CommandOrControl+Shift+J",
"F12",
"CommandOrControl+U",
"Alt+Left",
"Alt+Right",
"F11",
"Escape"
]
blockedShortcuts.forEach((accelerator) => {
try {
globalShortcut.register(
accelerator,
() => {
if (examLockdown) {
console.log(
`[SECURITY] Blocked shortcut: ${accelerator}`
)
if (mainWindow && !mainWindow.isDestroyed()) {
mainWindow.focus()
}
}
}
)
} catch (error) {
console.error(
`[SECURITY] Unable to register ${accelerator}:`,
error.message
)
}
})
}
function unregisterExamShortcuts() {
globalShortcut.unregisterAll()
}
// ============================================================
// CREATE WINDOW
// ============================================================
function createWindow() {
mainWindow = new BrowserWindow({
width: 1400,
height: 900,
minWidth: 1000,
minHeight: 700,
backgroundColor: "#f5f7fb",
webPreferences: {
preload: path.join(
__dirname,
"preload.cjs"
),
contextIsolation: true,
nodeIntegration: false,
sandbox: true
}
})
mainWindow.webContents.setWindowOpenHandler(
() => ({
action: "deny"
})
)
mainWindow.webContents.on(
"will-navigate",
(event, navigationUrl) => {
const currentUrl =
mainWindow.webContents.getURL()
if (examLockdown) {
event.preventDefault()
console.log(
"[SECURITY] Navigation blocked during examination:",
navigationUrl
)
return
}
if (
currentUrl &&
navigationUrl !== currentUrl
) {
event.preventDefault()
}
}
)
mainWindow.webContents.on(
"before-input-event",
(event, input) => {
if (!examLockdown) {
return
}
const key =
String(input.key || "").toLowerCase()
const blocked =
key === "f5" ||
key === "f11" ||
key === "f12" ||
key === "escape" ||
(
input.control &&
(
key === "r" ||
key === "l" ||
key === "w" ||
key === "u"
)
) ||
(
input.control &&
input.shift &&
(
key === "i" ||
key === "j"
)
) ||
(
input.alt &&
(
key === "left" ||
key === "right"
)
)
if (blocked) {
event.preventDefault()
console.log(
"[SECURITY] Blocked renderer shortcut:",
input.key
)
mainWindow.focus()
}
}
)
mainWindow.on(
"blur",
() => {
console.log(
"[SECURITY] ================================="
)
console.log(
"[SECURITY] RemoteExam window LOST FOCUS"
)
console.log(
"[SECURITY] Sending FOCUS_LOST to renderer"
)
console.log(
"[SECURITY] ================================="
)
if (
mainWindow &&
!mainWindow.isDestroyed()
) {
mainWindow.webContents.send(
"remote-exam-focus-lost"
)
mainWindow.webContents.send(
"exam:focusLost"
)
mainWindow.webContents.send(
"exam:focus-lost"
)
}
}
)
mainWindow.on(
"focus",
() => {
console.log(
"[SECURITY] ================================="
)
console.log(
"[SECURITY] RemoteExam window FOCUS RESTORED"
)
console.log(
"[SECURITY] Sending FOCUS_RESTORED to renderer"
)
console.log(
"[SECURITY] ================================="
)
if (
mainWindow &&
!mainWindow.isDestroyed()
) {
mainWindow.webContents.send(
"remote-exam-focus-restored"
)
mainWindow.webContents.send(
"exam:focusRestored"
)
mainWindow.webContents.send(
"exam:focus-restored"
)
}
}
)
mainWindow.on(
"close",
(event) => {
if (examLockdown) {
event.preventDefault()
console.log(
"[SECURITY] Window close blocked during examination"
)
mainWindow.focus()
}
}
)
mainWindow.on(
"enter-full-screen",
() => {
console.log(
"[SECURITY] Entered fullscreen"
)
}
)
mainWindow.on(
"leave-full-screen",
() => {
console.log(
"[SECURITY] Fullscreen exit detected"
)
if (examLockdown) {
setTimeout(() => {
if (
mainWindow &&
!mainWindow.isDestroyed()
) {
mainWindow.setFullScreen(true)
mainWindow.focus()
}
}, 100)
}
}
)
mainWindow.loadFile(
path.join(
__dirname,
"..",
"dist",
"index.html"
)
)
mainWindow.on(
"closed",
() => {
mainWindow = null
examLockdown = false
}
)
}
// ============================================================
// RESTORE FOCUS
// ============================================================
async function restoreFocus() {
if (
!mainWindow ||
mainWindow.isDestroyed()
) {
return false
}
mainWindow.focus()
return true
}
// ============================================================
// ENTER FULLSCREEN
// ============================================================
async function enterFullscreen() {
if (
!mainWindow ||
mainWindow.isDestroyed()
) {
return false
}
setExamLockdown(true)
mainWindow.setFullScreen(true)
mainWindow.focus()
console.log(
"[SECURITY] Examination fullscreen ENABLED"
)
return true
}
// ============================================================
// EXIT FULLSCREEN
// ============================================================
async function exitFullscreen() {
if (
!mainWindow ||
mainWindow.isDestroyed()
) {
return false
}
setExamLockdown(false)
mainWindow.setFullScreen(false)
console.log(
"[SECURITY] Examination fullscreen DISABLED"
)
return true
}
// ============================================================
// IPC HANDLERS
// ============================================================
ipcMain.handle(
"exam:restoreFocus",
restoreFocus
)
ipcMain.handle(
"exam:enterFullscreen",
enterFullscreen
)
ipcMain.handle(
"exam:exitFullscreen",
exitFullscreen
)
ipcMain.handle(
"remote-exam-restore-focus",
restoreFocus
)
ipcMain.handle(
"remote-exam-enter-fullscreen",
enterFullscreen
)
ipcMain.handle(
"remote-exam-exit-fullscreen",
exitFullscreen
)
ipcMain.handle(
"exam:setLockdown",
async (event, enabled) => {
setExamLockdown(enabled)
return examLockdown
}
)
ipcMain.handle(
"remote-exam-set-lockdown",
async (event, enabled) => {
setExamLockdown(enabled)
return examLockdown
}
)
// ============================================================
// APP READY
// ============================================================
app.whenReady().then(() => {
setupMediaPermissions()
session.defaultSession.webRequest.onHeadersReceived(
(details, callback) => {
callback({
responseHeaders: {
...details.responseHeaders
}
})
}
)
registerExamShortcuts()
createWindow()
app.on(
"activate",
() => {
if (
BrowserWindow.getAllWindows()
.length === 0
) {
createWindow()
}
}
)
})
// ============================================================
// APP WILL QUIT
// ============================================================
app.on(
"will-quit",
() => {
unregisterExamShortcuts()
}
)
// ============================================================
// CLOSE APP
// ============================================================
app.on(
"window-all-closed",
() => {
if (
process.platform !== "darwin"
) {
app.quit()
}
}
)