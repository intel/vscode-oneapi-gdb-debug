import { OutputChannel, window } from "vscode";

let channel: OutputChannel | undefined;

function getChannel(): OutputChannel | undefined {
    if (!channel) {
        console.log("Logger not initialized. Call log.init() first.");
        return;
    }
    return channel;
}

export const log = {
    init:  (name: string) => { channel ??= window.createOutputChannel(name); },
    show:  () => getChannel()?.show(),
    dispose: () => { channel?.dispose(); channel = undefined; },
    info:  (msg: string) => getChannel()?.appendLine(`[INFO]  ${msg}`),
    warn:  (msg: string) => getChannel()?.appendLine(`[WARN]  ${msg}`),
    error: (msg: string, err?: unknown) => {
        if (!channel) {
            console.error(`[ERROR] ${msg}`, err);
            return;
        }
        let message = `[ERROR] ${msg}`;

        if (err instanceof Error)
        {
            message = `${message} | name: ${err.name} | message: ${err.message} | stack: ${err.stack}`;
        } else {
            message = `${message} ${err}`;
        }
        channel.appendLine(message);
    },
};