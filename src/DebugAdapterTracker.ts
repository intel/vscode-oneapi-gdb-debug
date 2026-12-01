import { DebugAdapterTracker, DebugAdapterTrackerFactory, DebugSession, ProviderResult, FunctionBreakpoint, debug, window, ProgressLocation, Breakpoint, commands, workspace, Progress, DebugConfiguration, Terminal, EventEmitter, Pseudoterminal, SourceBreakpoint } from "vscode";
import { ChildProcess, spawn } from "child_process";
import { DebugSessionManager } from "./DebugSessionManager";
import { GdbOneApiDebugConfigurationProvider } from "./DebugConfigurationProvider";
import { SIMDViewProvider } from "./viewProviders/SIMDViewProvider";
import { log } from "./ExtensionLogger";
import { GdbServerName, InternalBreakpointFunctionName, InternalBreakpointModuleName, OneApiDebuggerName } from "./Consts";

export class CppvsdbgDebugAdapterTrackerFactory implements DebugAdapterTrackerFactory {
    private sessionManager: DebugSessionManager;
    private configurationProvider: GdbOneApiDebugConfigurationProvider;
    private simdViewProvider: SIMDViewProvider;
    private gdbserverLogging: {value: boolean};

    constructor(sessionManager: DebugSessionManager, configurationProvider: GdbOneApiDebugConfigurationProvider, simdViewProvider: SIMDViewProvider, gdbserverLogging: {value: boolean}) {
        this.sessionManager = sessionManager;
        this.configurationProvider = configurationProvider;
        this.simdViewProvider = simdViewProvider;
        this.gdbserverLogging = gdbserverLogging;
    }

    createDebugAdapterTracker(session: DebugSession): ProviderResult<DebugAdapterTracker> {
        return new CppvsdbgDebugAdapterTracker(session, this.sessionManager, this.configurationProvider, this.simdViewProvider, this.gdbserverLogging);
    }
}

class CppvsdbgDebugAdapterTracker implements DebugAdapterTracker {
    private session: DebugSession;
    private sessionManager: DebugSessionManager;
    private configurationProvider: GdbOneApiDebugConfigurationProvider;
    private simdViewProvider: SIMDViewProvider;
    private gdbserverLogging: {value: boolean};

    constructor(session: DebugSession, sessionManager: DebugSessionManager, configurationProvider: GdbOneApiDebugConfigurationProvider, simdViewProvider: SIMDViewProvider, gdbserverLogging: {value: boolean}) {
        this.session = session;
        this.sessionManager = sessionManager;
        this.configurationProvider = configurationProvider;
        this.simdViewProvider = simdViewProvider;
        this.gdbserverLogging = gdbserverLogging;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    public async onDidSendMessage(message: any) {
        try {
            if (message.type === "event" && message.event === "output") {
                const output = message.body?.output || "";
                const hasExpressionError = output.includes("Breakpoint error: expected an expression");

                if (hasExpressionError) {
                    for (const bp of debug.breakpoints) {
                        if (!(bp instanceof SourceBreakpoint)) {
                            continue;
                        }

                        const condition = bp.condition || "";

                        if (!condition.includes("-break-insert")) {
                            continue;
                        }

                        const fileAndLine = `${bp.location.uri.fsPath}:${bp.location.range.start.line + 1}`;

                        if (output.includes(fileAndLine)) {
                            message.body.output = undefined;
                            break;
                        }
                    }
                }
            }
            if (message.type === "event" && message.event === "process") {
                this.configurationProvider.debuggedProcess = message.body.systemProcessId;
            }
            if (message.type === "event" && message.event === "module" && message.body?.module.name === InternalBreakpointModuleName) {
                this.onZeModuleLoad();
            }
            if (message.type === "event" && message.event === "stopped" && message.body?.reason === "breakpoint") {
                await this.onZeModuleCreate(this.session, message);
                this.simdViewProvider.setView([], undefined);
            }
        } catch (e) {
            log.error("Failed to process debug adapter message:", e);
        }
    }

    /**
     * Arms a one-shot function breakpoint on `zeModuleCreate` once the Level Zero
     * loader module has been loaded by the debuggee. Any pre-existing breakpoint
     * of the same name is removed first to avoid duplicates.
     */
    private onZeModuleLoad() {
        try {
            const allBreakpoints = debug.breakpoints;
    
            for (const bp of allBreakpoints) {
                if (!(bp instanceof FunctionBreakpoint)) {continue;}
                if (bp.functionName === InternalBreakpointFunctionName) {
                    debug.removeBreakpoints([bp]);
                }
            }
            debug.addBreakpoints([new FunctionBreakpoint(InternalBreakpointFunctionName, true, undefined, undefined, `${InternalBreakpointFunctionName} hit!`)]);
        } catch (e) {
            log.error(`Failed to arm ${InternalBreakpointFunctionName} breakpoint:`, e);
        }
    }

    /**
     * Handles a "stopped at breakpoint" event by inspecting the current stack trace.
     *
     * - If the `zeModuleCreate` breakpoint was hit from within `ze_loader.dll`, the
     *   breakpoint is removed, a `gdbserver-ze` process is spawned, and the kernel
     *   debugger is attached.
     * - If the stack contains a `submit_with_event` frame (a "ghost" breakpoint caused
     *   by the debugger stopping in generated/internal code), the corresponding editor
     *   tab is closed and the session is resumed automatically.
     * @param session The debug session that reported the stopped event.
     * @param message The raw DAP message describing the stopped event.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private async onZeModuleCreate(session: DebugSession, message: any) {
        const allBreakpoints = debug.breakpoints;
    
        try {
            const response = await session.customRequest("stackTrace", { threadId: message.body.threadId, startFrame: 0, levels: 5 });
            const topFrame = response.stackFrames?.[0];
    
            if (topFrame?.name?.includes(InternalBreakpointModuleName)) {
                const handled = await window.withProgress({
                    location: ProgressLocation.Notification,
                    title: "Waiting for debugger to attach...",
                    cancellable: false
                }, async(progress) => {
                    progress.report({ message: `Spawning ${GdbServerName} and attaching kernel debugger...` });
                    return await this.handleZeModuleCreateHit(session, allBreakpoints, progress);
                });
    
                if (handled) {return;}
            }
    
            const handledGhost = await this.handleGhostBreakpoint(session, message);
    
            if (handledGhost) {return;}
        } catch (e) {
            log.error("Failed to get stack trace:", e);
        }
    }

    /**
     * Removes the `zeModuleCreate` function breakpoint (if present), spawns the
     * `gdbserver-ze` process, and attaches the kernel debugger.
     * @param session The debug session that reported the stopped event.
     * @param allBreakpoints The current set of registered breakpoints.
     * @returns `true` if the `zeModuleCreate` breakpoint was found and handled.
     */
    private async handleZeModuleCreateHit(session: DebugSession, allBreakpoints: readonly Breakpoint[], progress: Progress<{ message?: string }>): Promise<boolean> {
        for (const bp of allBreakpoints) {
            if (!(bp instanceof FunctionBreakpoint)) {continue;}
            if (bp.functionName === InternalBreakpointFunctionName) {
                log.info(`${InternalBreakpointFunctionName} was hit!`);
                debug.removeBreakpoints([bp]);

                const config = this.checkGdbConfigAvailability(session);

                if (!config) {
                    window.showErrorMessage(`Could not find ${OneApiDebuggerName} config`);
                    return false;
                }
                progress.report({ message: `Spawning ${GdbServerName}...` });
                const gdbserverzeProcess = await this.spawnInteractiveTerminal(GdbServerName, [...(this.gdbserverLogging.value ? ["--debug"] : []), ...["--multi", "--once", ":1234"]]);

                if (gdbserverzeProcess?.pid === undefined) {
                    window.showErrorMessage(`Failed to start ${GdbServerName}`);
                    log.error(`Failed to start ${GdbServerName}`);
                    return false;
                }
                this.sessionManager.gdbserverzeProcess = gdbserverzeProcess;
                progress.report({ message: "Attaching kernel debugger..." });
                await this.attachKernelDebugger(session, config);
                await commands.executeCommand("workbench.action.debug.continue");
                return true;
            }
        }
        return false;
    }

    /**
     * Detects a "ghost" breakpoint stop caused by generated/internal code (a frame
     * named `submit_with_event` in the stack trace), closes the corresponding
     * editor tab, and resumes the session.
     * @param session The debug session that reported the stopped event.
     * @param message The raw DAP message describing the stopped event.
     * @returns `true` if a ghost breakpoint was found and handled.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private async handleGhostBreakpoint(session: DebugSession, message: any): Promise<boolean> {
        const response = await session.customRequest("stackTrace", { threadId: message.body.threadId, startFrame: 0, levels: 40 });
        const ghostBp = response.stackFrames?.find((frame: { name: string | string[] }) => frame.name.includes("submit_with_event"));
    
        if (!ghostBp) {return false;}
    
        log.info(`Found ghost breakpoint at submit_with_event: ${ghostBp}`);
        try {
            for (const tabGroup of window.tabGroups.all) {
                for (const tab of tabGroup.tabs) {
                    const tabPath = (tab.input as { uri?: { fsPath: string } })?.uri?.fsPath;
                    
                    if (tabPath && tabPath === ghostBp.source?.path) {
                        await window.tabGroups.close(tab);
                        log.info(`Tab "${tabPath}" closed successfully.`);
                    }
                }
            }
            await commands.executeCommand("workbench.action.debug.continue");
            return true;
        } catch (e) {
            log.error("Failed to dismiss ghost breakpoint:", e);
        }
        return false;
    }

    /**
     * Finds the launch configuration whose `miDebuggerPath` refers to gdb-oneapi
     * and starts it as a child debug session of the given host session, enabling
     * kernel-level debugging.
     * @param session The parent (host) debug session to attach the kernel debugger to.
     */
    private async attachKernelDebugger(session: DebugSession, gdbOneApiConfig: DebugConfiguration) {
        try {
            await debug.startDebugging(session.workspaceFolder, gdbOneApiConfig, session);
        } catch (e) {
            log.error("Failed to attach kernel debugger:", e);
        }
    }

    private checkGdbConfigAvailability(session: DebugSession): DebugConfiguration | undefined {
        const launchConfig = workspace.getConfiguration("launch");
        let gdbOneApiConfig = launchConfig.configurations.find((c: { name: string | undefined }) => c.name === session.configuration?.gdboneapiConfig);
    
        if (!gdbOneApiConfig) {
            gdbOneApiConfig = launchConfig.configurations.find((c: { miDebuggerPath: string | undefined }) => c.miDebuggerPath?.includes(OneApiDebuggerName));
        }
    
        if (!gdbOneApiConfig) {
            log.error(`attachKernelDebugger: no ${OneApiDebuggerName} launch configuration found`);
            return;
        }

        return gdbOneApiConfig;
    }

    private spawnInteractiveTerminal(
        command: string,
        args: string[]
    ): Promise<ChildProcess | undefined> {
        function findExistingTerminal(name: string): Terminal | undefined {
            return window.terminals.find((t) => t.name === name);
        }

        function getTimestampLine(): string {
            const now = new Date().toLocaleString();

            return `\x1b[34m--- ${now} ---\x1b[0m\r\n`;
        }
        return new Promise((resolve, reject) => {
            const terminalName = command;
            const existingTerminal = findExistingTerminal(terminalName);

            if (existingTerminal) {
                existingTerminal.show();
            }

            const writeEmitter = new EventEmitter<string>();
            let proc: ChildProcess | undefined;

            const pty: Pseudoterminal = {
                onDidWrite: writeEmitter.event,
                onDidClose: new EventEmitter<number | void>().event,

                open() {
                    writeEmitter.fire(getTimestampLine());

                    proc = spawn(command, args, {
                        env: process.env,
                        shell: false,
                    });

                    proc.on("spawn", () => {
                        resolve(proc);
                    });

                    const toTerminal = (data: Buffer | string): string =>
                        data.toString().replace(/\r?\n/g, "\r\n");

                    proc.stdout?.on("data", (data) => {
                        writeEmitter.fire(toTerminal(data));
                    });

                    proc.stderr?.on("data", (data) => {
                        writeEmitter.fire(`\x1b[33m${toTerminal(data)}\x1b[0m`);
                    });

                    proc.on("error", (err) => {
                        writeEmitter.fire(`\x1b[31mFailed to start: ${err.message}\r\n\x1b[0m`);
                        reject(err);
                    });

                    proc.on("close", (code) => {
                        const color = code === 0 ? "\x1b[32m" : "\x1b[31m";

                        writeEmitter.fire(`\r\n${color}Process exited with code ${code}\x1b[0m\r\n`);
                        writeEmitter.fire("\x1b[90mTerminal will remain open.\x1b[0m\r\n");
                    });
                },

                handleInput(data: string) {
                    proc?.stdin?.write(data);
                },

                close() {
                    proc?.kill();
                },
            };

            if (existingTerminal) {
                existingTerminal.dispose();
            }

            const terminal = window.createTerminal({
                name: terminalName,
                pty,
            });

            terminal.show();
        });
    }
}
