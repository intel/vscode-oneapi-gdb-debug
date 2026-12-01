import { CancellationToken, debug, DebugConfiguration, DebugConfigurationProvider, ProviderResult, SourceBreakpoint, WorkspaceFolder } from "vscode";
import { log } from "./ExtensionLogger";
import { OneApiDebuggerName } from "./Consts";

export class GdbOneApiDebugConfigurationProvider implements DebugConfigurationProvider {
    private _debuggedProcess: number | undefined;
    constructor() {
        this._debuggedProcess = undefined;
    }

    public get debuggedProcess(): number | undefined {
        return this._debuggedProcess;
    }

    public set debuggedProcess(value: number | undefined) {
        this._debuggedProcess = value;
    }
    
    resolveDebugConfiguration(folder: WorkspaceFolder | undefined, config: DebugConfiguration, token?: CancellationToken): ProviderResult<DebugConfiguration> {
        log.info(`launch config: ${config}`);
        try {
            if (config.MIMode === "gdb" && config.miDebuggerPath === OneApiDebuggerName) {
                if(!config.setupCommands) {
                    config.setupCommands = [];
                }

                config.processId = this._debuggedProcess;
                config.setupCommands.push({ "text": "set architecture intelgt", "ignoreFailures": true });
                config.setupCommands.push({ "text": "set breakpoint pending on", "ignoreFailures": true });
                config.setupCommands.push({ "text": "target extended-remote :1234", "ignoreFailures": true });
        
                const bps = debug.breakpoints;
        
                for (const bp of bps) {
                    if (!(bp instanceof SourceBreakpoint)) {
                        continue;
                    }
                    const toSet = { "text": `break ${bp.location.uri.fsPath}:${bp.location.range.start.line + 1}${bp.condition ? ` if ${bp.condition}` : ""}`, "ignoreFailures": true };

                    config.setupCommands.push(toSet);
                }
            }
        } catch (e) {
            log.error(`Failed to resolve ${OneApiDebuggerName} debug configuration:`, e);
        }
        
        return config;
    }
}