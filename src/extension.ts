/**
 * Copyright (c) 2021-2025 Intel Corporation
 * SPDX-License-Identifier: MIT
 */
"use strict";
import * as vscode from "vscode";
import { LaunchConfigurator } from "./LaunchConfigurator";
import { DebuggerCommandsPanel, getWebviewOptions, UserHelp } from "./UserHelp";
import { SimdProvider } from "./SimdProvider";
import { SIMDWatchProvider } from "./SimdWatchProvider";
import { SIMDViewProvider } from "./viewProviders/SIMDViewProvider";
import { ThreadInfoViewProvider } from "./viewProviders/threadInfoViewProvider";
import { DeviceViewProvider } from "./viewProviders/deviceViewProvider";
import { SelectedLaneViewProvider } from "./viewProviders/selectedLaneViewProvider";
import { SIMDWatchViewProvider } from "./viewProviders/SIMDWatchViewProvider";
import { SchedulerLocking } from "./SchedulerLocking";
import { SyscheckViewProvider } from "./viewProviders/syschecksTreeViewProvider";
import { CppvsdbgDebugAdapterTrackerFactory } from "./DebugAdapterTracker";
import { DebugSessionManager } from "./DebugSessionManager";
import { GdbOneApiDebugConfigurationProvider } from "./DebugConfigurationProvider";
import { log } from "./ExtensionLogger";


function checkExtensionsConflict() {
    // The function of generating a launcher configuration from an deprecated extension conflicts with the same function from the current one.
    const deprecatedExtension = vscode.extensions.getExtension("intel-corporation.oneapi-launch-configurator");
    const actualExtension = vscode.extensions.getExtension("intel-corporation.oneapi-analysis-configurator"); // if only the deprecated version is installed, otherwise the new version will solve this problem and no action is required.

    if (actualExtension === undefined && deprecatedExtension !== undefined) {
        if (deprecatedExtension) {
            const Update = "Update";
            const deprExtName = deprecatedExtension.packageJSON.displayName;

            vscode.window.showInformationMessage(`${deprExtName} is a deprecated version. This may lead to the unavailability of overlapping functions.`, Update, "Ignore")
                .then((selection) => {
                    if (selection === Update) {
                        vscode.commands.executeCommand("workbench.extensions.uninstallExtension", deprecatedExtension.id).then(function() {
                            vscode.window.showErrorMessage(`Completed uninstalling ${deprExtName} extension.`);
                            vscode.commands.executeCommand("workbench.extensions.installExtension", "intel-corporation.oneapi-analysis-configurator").then(function() {
                                const actualExtension = vscode.extensions.getExtension("intel-corporation.oneapi-analysis-configurator");

                                if (actualExtension) {
                                    const Reload = "Reload";

                                    vscode.window.showInformationMessage("Extension update completed. Please reload Visual Studio Code.", Reload)
                                        .then((selection) => {
                                            if (selection === Reload) {
                                                vscode.commands.executeCommand("workbench.action.reloadWindow");
                                            }
                                        });
                                } else {
                                    vscode.window.showErrorMessage("Extension could not be installed.");
                                }
                            });
                        });
                    }
                });
        }
    }
}


export function activate(context: vscode.ExtensionContext): void {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const schedulerLocking = new SchedulerLocking(context);

    context.globalState.update("ThreadFilter", undefined);
    const syscheckProvider = new SyscheckViewProvider(context);

    vscode.window.registerTreeDataProvider("intelOneAPI.syscheckView", syscheckProvider);

    context.subscriptions.push(
        vscode.commands.registerCommand("intelOneAPI.syscheckView.refresh", () => syscheckProvider.refresh())
    );

    // Add the status bar item
    const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);

    statusBarItem.command = "intelOneAPI.syscheckView.focusAndRun";
    statusBarItem.text = "$(syscheck-icon)";
    statusBarItem.tooltip = "Focus on Debugger Healths Checks for oneAPI and Run";
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);

    context.subscriptions.push(
        vscode.commands.registerCommand("intelOneAPI.syscheckView.focusAndRun", async() => {
            // Focus the Explorer view
            await vscode.commands.executeCommand("workbench.view.explorer");

            // Reveal the specific tree view
            await vscode.commands.executeCommand("workbench.view.extension.intelOneAPI_syscheckView");

            // Run the syscheckView command
            await vscode.commands.executeCommand("intelOneAPI.syscheckView.run");
        })
    );

    // Checking for outdated versions of extensions in the VS Code environment
    checkExtensionsConflict();

    if (process.platform !== "linux" && process.platform !== "win32") {
        vscode.window.showWarningMessage("The macOS operating system is not currently supported by the \"GDB GPU Support for Intel® oneAPI Toolkits\" extension. Debugging remote Linux or Windows systems from macOS host is supported when using the various Microsoft \"Remote\" extensions.");
    }

    const simdWatchViewProvider = new SIMDWatchViewProvider(context.extensionUri, context);
    const simdWatchViewDisposable = vscode.window.registerWebviewViewProvider(
        SIMDWatchViewProvider.viewType,
        simdWatchViewProvider
    );

    context.subscriptions.push(simdWatchViewDisposable);

    const simdWatchProvider = new SIMDWatchProvider(context, simdWatchViewProvider);
    const threadInfoViewProvider = new ThreadInfoViewProvider(context.extensionUri);
    const threadInfoViewDisposable = vscode.window.registerWebviewViewProvider(
        ThreadInfoViewProvider.viewType,
        threadInfoViewProvider
    );

    context.subscriptions.push(threadInfoViewDisposable);

    const selectedLaneViewProvider = new SelectedLaneViewProvider(context.extensionUri);
    const selectedLaneViewDisposable = vscode.window.registerWebviewViewProvider(
        SelectedLaneViewProvider.viewType,
        selectedLaneViewProvider
    );

    // Init SimdWatch panel
    simdWatchProvider.fetchSimdWatchPanel();

    context.subscriptions.push(selectedLaneViewDisposable);

    const simdViewProvider = new SIMDViewProvider(context, threadInfoViewProvider, selectedLaneViewProvider);
    const simdViewDisposable = vscode.window.registerWebviewViewProvider(
        SIMDViewProvider.viewType,
        simdViewProvider
    );

    simdViewProvider.activeLaneSymbol = vscode.workspace.getConfiguration("intelOneAPI.debug").get<string>("ACTIVE_LANE_SYMBOL");
    simdViewProvider.inactiveLaneSymbol = vscode.workspace.getConfiguration("intelOneAPI.debug").get<string>("INACTIVE_LANE_SYMBOL");

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration("intelOneAPI.debug.ACTIVE_LANE_SYMBOL")) {
            simdViewProvider.activeLaneSymbol = vscode.workspace.getConfiguration("intelOneAPI.debug").get<string>("ACTIVE_LANE_SYMBOL");
        }
        if (e.affectsConfiguration("intelOneAPI.debug.INACTIVE_LANE_SYMBOL")) {
            simdViewProvider.inactiveLaneSymbol = vscode.workspace.getConfiguration("intelOneAPI.debug").get<string>("INACTIVE_LANE_SYMBOL");
        }
    }));
    
    log.dispose();
    let sessionManager: DebugSessionManager | undefined;
    let disableVerboseLoggingCallback = () => {
        log.dispose();
        vscode.window.showInformationMessage("Verbose logging has been disabled");
    };
    let enableVerboseLoggingCallback = (message?: string) => {
        const logWindowName = context.extension.packageJSON.name;

        log.init(logWindowName);
        vscode.window.showInformationMessage(`Verbose logging has been enabled.\nCheck "Output" -> "${logWindowName}" ${message ? message : ""}`);
    };

    if (process.platform === "win32") {
        sessionManager = new DebugSessionManager(context);
        const gdbOneApiDebugConfigurationProvider = new GdbOneApiDebugConfigurationProvider();
        const gdbserverVerboseDebug: {value: boolean} = { value: false };

        context.subscriptions.push(...[
            vscode.debug.registerDebugConfigurationProvider("cppdbg", gdbOneApiDebugConfigurationProvider),
            vscode.debug.registerDebugAdapterTrackerFactory("cppvsdbg", new CppvsdbgDebugAdapterTrackerFactory(sessionManager, gdbOneApiDebugConfigurationProvider, simdViewProvider, gdbserverVerboseDebug)),
        ]);
        disableVerboseLoggingCallback = ((base) => () => {
            base();
            gdbserverVerboseDebug.value = false;
        })(disableVerboseLoggingCallback);
        enableVerboseLoggingCallback = ((base) => () => {
            base("and \"Terminal\" -> \"gdbserver-ze\"");
            gdbserverVerboseDebug.value = true;
        })(enableVerboseLoggingCallback);
    }

    context.subscriptions.push(...[
        vscode.commands.registerCommand("intelOneAPI.logging.disableVerboseLogging", disableVerboseLoggingCallback),
        vscode.commands.registerCommand("intelOneAPI.logging.enableVerboseLogging", enableVerboseLoggingCallback)
    ]);
    context.subscriptions.push(simdViewDisposable);
    const deviceViewProvider = new DeviceViewProvider(context.extensionUri);
    const deviceViewDisposable = vscode.window.registerWebviewViewProvider(
        DeviceViewProvider.viewType,
        deviceViewProvider
    );

    context.subscriptions.push(deviceViewDisposable);

    const simd = new SimdProvider(context, simdViewProvider, deviceViewProvider, simdWatchProvider, process.platform === "win32" ? sessionManager : undefined);

    simd.showActiveThreadsOnly = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("SHOW_ONLY_ACTIVE");

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration("intelOneAPI.debug.SHOW_ONLY_ACTIVE")) {
            simd.showActiveThreadsOnly = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("SHOW_ONLY_ACTIVE");
        }
    }));

    // Register the commands that will interact with the user and write the launcher scripts.

    const launchConfigurator = new LaunchConfigurator();

    launchConfigurator.disableGDBCheck = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("DISABLE_ONEAPI_GDB_PATH_NOTIFICATION");
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration("intelOneAPI.debug.DISABLE_ONEAPI_GDB_PATH_NOTIFICATION")) {
            launchConfigurator.disableGDBCheck = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("DISABLE_ONEAPI_GDB_PATH_NOTIFICATION");
        }
    }));

    launchConfigurator.disableENVCheck = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("DISABLE_ONEAPI_ENV_NOTIFICATION");
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration("intelOneAPI.debug.DISABLE_ONEAPI_ENV_NOTIFICATION")) {
            launchConfigurator.disableGDBCheck = vscode.workspace.getConfiguration("intelOneAPI.debug").get<boolean>("DISABLE_ONEAPI_ENV_NOTIFICATION");
        }
    }));

    launchConfigurator.checkGdb();
    if (vscode.workspace.workspaceFolders) {
        launchConfigurator.checkLaunchConfig();
    }
    context.subscriptions.push(vscode.commands.registerCommand("intelOneAPI.launchConfigurator.generateLaunchJson", () => launchConfigurator.makeLaunchFile()));
    context.subscriptions.push(vscode.commands.registerCommand("intelOneAPI.debug.makeBreak", () => simd.addSimdBreakPointsFromEditor()));

    // Register commands that will let user search through documentation easily
    const userHelp = new UserHelp();

    context.subscriptions.push(vscode.commands.registerCommand("intelOneAPI.userHelp.openOnlineDocumentation", () => userHelp.openOnlineDocumentation()));

    context.subscriptions.push(
        vscode.commands.registerCommand("intelOneAPI.userHelp.displayDebuggerCommands", () => {
            DebuggerCommandsPanel.createOrShow(context.extensionUri);
        })
    );

    if (vscode.window.registerWebviewPanelSerializer) {
        // Make sure we register a serializer in activation event
        vscode.window.registerWebviewPanelSerializer(DebuggerCommandsPanel.viewType, {
            async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel, state) {
                log.info(`Got state: ${state}`);
                // Reset the webview options so we use latest uri for `localResourceRoots`.
                webviewPanel.webview.options = getWebviewOptions(context.extensionUri);
                DebuggerCommandsPanel.revive(webviewPanel, context.extensionUri);
            }
        });
    }

    const tsExtension = vscode.extensions.getExtension("ms-vscode.cpptools");

    if (!tsExtension) {
        const GoToInstall = "Install C/C++ Extension";

        vscode.window.showInformationMessage("No extension for C/C++ was found. Please install it to run Intel oneAPI launch configurations.", GoToInstall)
            .then((selection) => {
                if (selection === GoToInstall) {
                    vscode.commands.executeCommand("workbench.extensions.installExtension", "ms-vscode.cpptools");
                }
            });
    }
}

export function deactivate() {
    log.dispose();
}
