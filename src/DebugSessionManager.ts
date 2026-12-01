import { debug, DebugSession, Disposable, ExtensionContext, SourceBreakpoint } from "vscode";
import { promisify } from "util";
import { exec, ChildProcess } from "child_process";
import { log } from "./ExtensionLogger";
import { OneApiDebuggerName } from "./Consts";

const execAsync = promisify(exec);

export class DebugSessionManager {
    private _activeSessions: DebugSession[];
    private _gdbserverzeProcess: ChildProcess | undefined;
    private _gdboneapiPID: number | undefined;
    private _gdbProcessesBeforeGdbOneApi: { ProcessId: number }[] | undefined;

    constructor(context: ExtensionContext) {
        this._activeSessions = [];
        context.subscriptions.push(this.onTerminateDebugSession());
        context.subscriptions.push(this.onDidStartDebugSession());
        context.subscriptions.push(this.onBreakpointRemove());
    }

    public get activeSessions(): DebugSession[] {
        return this._activeSessions;
    }

    public get gdbserverzeProcess(): ChildProcess | undefined {
        return this._gdbserverzeProcess;
    }

    public set gdbserverzeProcess(value: ChildProcess | undefined) {
        this._gdbserverzeProcess = value;
    }

    /**
     * Listens for debug sessions terminating, removes them from the tracked
     * session list, and — if the terminated session was not the gdb-oneapi
     * session itself — tears down any still-attached gdb-oneapi session so it
     * isn't left running after the host session exits on its own.
     * @returns A disposable that unregisters the listener.
     */
    private onTerminateDebugSession(): Disposable {
        return debug.onDidTerminateDebugSession(async(session) => {
            try {
                const index = this._activeSessions.indexOf(session);
    
                if (index !== -1) {this._activeSessions.splice(index, 1);}
    
                // The host session exited on its own (no explicit disconnect) — the gdb-oneapi session would otherwise be left attached.
                debug.stopDebugging(session.parentSession);
                await this.terminateGdbOneApiSession();
                log.info(`session "${session.name}" fully stopped`);
                this._activeSessions.length = 0;
            } catch (e) {
                log.error("Failed to handle debug session termination:", e);
            }
        });
    }

    /**
     * Stops and fully tears down the active gdb-oneapi debug session: kills the
     * `gdbserver-ze` child process, requests the session to stop, force-kills any
     * remaining `gdb-oneapi.exe` process, and removes the session from tracking.
     */
    private async terminateGdbOneApiSession() {
        if (this._gdbserverzeProcess) {
            try {
                this._gdbserverzeProcess.kill();
                log.info("gdbserver-ze process killed");
            } catch (e) {
                log.error("Failed to kill gdbserver-ze process:", e);
            } finally {
                this._gdbserverzeProcess = undefined;
            }
        }
    
        const gdbSession = this._activeSessions.find(s => s.configuration.miDebuggerPath === OneApiDebuggerName);
    
        if (!gdbSession) {return;}
        try {
            await debug.stopDebugging(gdbSession);
        } catch (e) {
            log.error(`Failed to stop ${OneApiDebuggerName} debug session:`, e);
        }
        try {
            await this.forceKillGdbOneApi();
        } catch (e) {
            log.error(`Failed to stop ${OneApiDebuggerName} session:`, e);
        }
    
        const gdbSessionIndex = this._activeSessions.indexOf(gdbSession);
        
        if (gdbSessionIndex !== -1) {
            this._activeSessions.splice(gdbSessionIndex, 1);
        }
        this._gdbserverzeProcess = undefined;
    }

    /**
     * On Windows, finds any running `gdb-oneapi.exe` processes and force-kills
     * them (and their child processes) via `taskkill`. No-op on other platforms.
     */
    private async forceKillGdbOneApi(): Promise<void> {
        if (process.platform !== "win32") {
            return;
        }

        try {
            await execAsync(`taskkill /PID ${this._gdboneapiPID} /T /F`);
            log.info(`forceKillGdbOneApi: killed pid ${this._gdboneapiPID}`);
            this._gdboneapiPID = undefined;
            this._gdbProcessesBeforeGdbOneApi = undefined;
        } catch (e) {
            log.error(`forceKillGdbOneApi: could not kill ${OneApiDebuggerName} process`, e);
        }
    }

    /**
     * Tracks every debug session that starts so it can later be looked up
     * (e.g. to find the active gdb-oneapi session) or cleaned up on termination.
     * @returns A disposable that unregisters the listener.
     */
    private onDidStartDebugSession(): Disposable {
        return debug.onDidStartDebugSession(async(session) => {
            this._activeSessions.push(session);
            if (session.configuration.miDebuggerPath !== OneApiDebuggerName) {
                this._gdbProcessesBeforeGdbOneApi = await this.getRunningGdbOneApiPID();
            }
            if (session.configuration.miDebuggerPath === OneApiDebuggerName) {
                const processes = await this.getRunningGdbOneApiPID();
                const process = processes?.filter(x => !this._gdbProcessesBeforeGdbOneApi?.some(p => p.ProcessId === x.ProcessId))?.pop();

                if (process) {
                    this._gdboneapiPID = process.ProcessId;
                }
            }
        });
    }

    /**
     * Listens for breakpoints removed by the user and forwards the removal to the
     * active gdb-oneapi debug session via an `-exec clear` request, since the
     * underlying debug adapter does not automatically pick up breakpoint deletions.
     * @returns A disposable that unregisters the listener.
     */
    private onBreakpointRemove(): Disposable {
        return debug.onDidChangeBreakpoints((event) => {
            if (event.removed.length > 0) {
                event.removed.forEach(async(breakpoint) => {
                    if (breakpoint instanceof SourceBreakpoint) {
                        const toRemove = debug.breakpoints.filter((bp): bp is SourceBreakpoint => {
                            const location = (bp as SourceBreakpoint)?.location;

                            if (!location?.uri || !location?.range) {
                                return false;
                            }

                            const isSamePath = location.uri.fsPath === breakpoint.location.uri.fsPath;
                            const isSameLine = location.range.start.line === breakpoint.location.range.start.line;

                            return isSamePath && isSameLine;
                        });

                        if (toRemove.length > 0) {
                            debug.removeBreakpoints(toRemove);
                        }
                        const session = this._activeSessions.find(s => s.configuration.miDebuggerPath === OneApiDebuggerName);
    
                        if (session) {
                            const breakpointToRemove = `${breakpoint.location.uri.fsPath}:${breakpoint.location.range.start.line + 1}`;

                            log.info(`Removing breakpoint at ${breakpointToRemove}`);
                            try {
                                const result = await session?.customRequest("evaluate", { expression: `-exec clear ${breakpointToRemove}`, context: "repl" });

                                log.info(`Breakpoint removed: ${result}`);
                            } catch (e) {
                                log.error(`Failed to remove breakpoint at ${breakpointToRemove}:`, e);
                            }
                        }
                    }
                });
            }
        });
    }

    private async getRunningGdbOneApiPID(): Promise<{ ProcessId: number }[]> {
        try {
            const { stdout } = await execAsync(
                `powershell -NoProfile -Command \"Get-CimInstance Win32_Process -Filter \\\"Name='${OneApiDebuggerName}.exe'\\\" | Select-Object ProcessId | ConvertTo-Json -Compress\"`
            );
            const parsed = JSON.parse(stdout || "[]");
            const procs: { ProcessId: number }[] = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

            return procs;
        } catch (e) {
            log.error(`Failed to get running ${OneApiDebuggerName} PID:`, e);
            return [];
        }
    }
}