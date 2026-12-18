## GDB with GPU Debug Support for Intel® oneAPI Toolkits

This extension for Visual Studio Code (VS Code) enables
additional features of GPU debugging with GDB for Intel® oneAPI toolkits.

![FullView](/media/full.png)

To learn more about using extensions with oneAPI, see [Using Visual Studio Code with Intel® oneAPI Toolkits](https://www.intel.com/content/www/us/en/develop/documentation/using-vs-code-with-intel-oneapi/top.html).

## Get started
This extension supports GPU debugging on Linux and Windows.

On Linux, start with [Get Started with Intel® Distribution for GDB* on Linux* OS Host](https://www.intel.com/content/www/us/en/docs/distribution-for-gdb/get-started-guide-linux/2025-1/overview.html).

On Windows:
1. Install the Intel oneAPI development tools, including Intel Distribution for GDB, and a supported Intel GPU driver for your hardware and toolkit version.
2. Install the [Microsoft C/C++ extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools) in VS Code alongside this extension. Windows debugging uses the Microsoft C++ debugger for host code and `gdb-oneapi` for GPU kernels.
3. Install the [Environment Configurator for Intel Software Developer Tools](https://marketplace.visualstudio.com/items?itemName=intel-corporation.oneapi-environment-configurator). It allows to initialize oneapi environment with `Intel oneAPI: Initialize default environment variables` command.
4. Build your application with debug information and optimizations disabled, then generate the configurations as described below.

## Prepare Launch Configuration
Launch configuration generation is available for Linux and Windows target platforms.

This extension enables the ability to prepare launch configurations for running
and debugging projects created using Intel oneAPI toolkits:

1. Open your DPC++ project in VS Code.
2. Build your DPC++ project with debug information and optimizations disabled
   (for example, `-g` and `-O0` with `icpx`, or `/Zi` and `/Od` with `icx-cl` on Windows).
3. Press `Ctrl+Shift+P ( or View -> Command Palette... )` to open the Command
   Palette.
4. Type **Intel oneAPI** and select `Intel oneAPI: Generate launch configurations`.
5. Follow the prompts to add a DPC++ launch configuration.
6. Open the C++ source file(s) that you will be debugging in the VS Code edit window.
7. Open **Run and Debug** (`Ctrl+Shift+D`) and select the generated configuration from `.vscode/launch.json`. On Linux, select the `gdb-oneapi` **Launch** configuration. On Windows, select the `cppvsdbg` **Launch** configuration described below. Press `F5` to start debugging.

### Windows debugging configurations

On Windows, the generator creates two linked configurations:

* `(cppvsdbg) <executable> Launch` starts the application with the Microsoft C++ debugger for host debugging.
* `(gdb-oneapi) <executable> Attach` is used for GPU kernel debugging. The host configuration's `gdboneapiConfig` property identifies this configuration by name.

Start the `cppvsdbg` **Launch** configuration, not the GPU **Attach** configuration directly. The extension starts `gdbserver-ze` and attaches `gdb-oneapi` automatically when the application initializes GPU debugging. Set breakpoints in your host and kernel source before starting.

Keep `program` and `cwd` correct in both configurations. Set host application arguments, environment variables, and `stopAtEntry` in the `cppvsdbg` configuration; the generator's GPU configuration does not replace these host settings. If you rename the GPU configuration, update `gdboneapiConfig` in the host configuration to match.

Note that you can modify the configuration manually. For example, you may need to change:

* `"args"` - An array of arguments to be passed to your app by the debugger.
* `"stopAtEntry"` - Setting to "true" forces a break on your main() function. Default value is false.
* `"cwd"` - Sets the working directory of the application launched by the debugger.
* `"environment"` - Environment variables to add to the environment for the program.


More information about all the `launch.json` features can be found at [Configuring C/C++ debugging](https://code.visualstudio.com/docs/cpp/launch-json-reference).

### Example Windows debugging configuration

```json
{
   "name": "(gdb-oneapi) array-transform.exe Attach",
   "miDebuggerPath": "gdb-oneapi",
   "MIMode": "gdb",
   "type": "cppdbg",
   "request": "attach",
   "program": "${workspaceFolder}/out/array-transform.exe",
   "cwd": "${workspaceFolder}/out",
   "externalConsole": false,
   "setupCommands": [
         {
            "description": "Disable MI-async",
            "text": "set mi-async off",
            "ignoreFailures": true
         },
         {
            "description": "Enable auto-load for all paths. Considered a security risk. See link for details: https://sourceware.org/gdb/current/onlinedocs/gdb.html/Auto_002dloading-safe-path.html",
            "text": "set auto-load safe-path /",
            "ignoreFailures": true
         },
         {
            "description": "Enable pretty-printing for gdb",
            "text": "set print pretty on",
            "ignoreFailures": true
         },
         {
            "description": "Enable pretty-printing for mi/gdb",
            "text": "-enable-pretty-printing",
            "ignoreFailures": true
         },
         {
            "description": "Set Disassembly Flavor to Intel",
            "text": "set disassembly intel",
            "ignoreFailures": true
         },
         {
            "description": "Do not display function arguments when printing a stack frame",
            "text": "set print frame-arguments none",
            "ignoreFailures": true
         }
   ]
},
{
   "name": "(cppvsdbg) array-transform.exe Launch",
   "type": "cppvsdbg",
   "request": "launch",
   "program": "${workspaceFolder}/out/array-transform.exe",
   "cwd": "${workspaceFolder}/out",
   "args": [],
   "stopAtEntry": false,
   "console": "integratedTerminal",
   "environment": [
      {
         "name": "ZET_ENABLE_PROGRAM_DEBUGGING",
         "value": "1"
      },
      {
         "name": "ONEAPI_DEVICE_SELECTOR",
         "value": "level_zero:0"
      }
   ],
   "gdboneapiConfig": "(gdb-oneapi) array-transform.exe Attach"
}
```
## Debugger Health Checks for oneAPI

![Debugger Health Checks](/media/healthCheckC.png)

The Debugger Health Checks provide a tool for verifying the setup and functionality of the oneAPI environment and debugger. It allows you to run a series of tests to ensure that key components, such as GPU drivers, environment variables, and debugging tools, are correctly configured.

### How to Use:
1. Open the Debugger Health Checks panel by clicking on the stethoscope icon in the status bar or pressing Run in the panel.

![Debugger Health Checks](/media/healthCheckR.png)

2. The tests will automatically execute, and results will be displayed in a tree format. Each check will show whether it passed, failed, or requires attention (warning).
3. Hover over each test result to view additional information about the specific check, including version numbers and recommendations on how to resolve issues.


## Settings
### Symbolic indication of SIMD lanes
In the settings, you can specify an additional designation for active and inactive lanes using any text character. This may be useful for clearer recognition of lane status.

![Symbolic indication](/media/symbols.png)

### Display Threads Settings
In the settings, there's an option to enable or disable the display of inactive threads. This can help users focus on active threads or get a comprehensive view of all threads.

![Show incative](/media/show_inactive.png)

## oneAPI GPU Threads View
In the debug view, this extension provides oneAPI GPU Threads View, which displays the SIMD lane state of an Intel GPU thread. The view will automatically populate when hitting a GPU thread breakpoint.

The specific values corresponding to the status of the SIMD lanes in your current color scheme can be found in the SIMD Lanes tooltip. Dark blue represents active lanes that are stopped at a breakpoint, light blue indicates active lanes that do not meet breakpoint conditions, and grey indicates inactive lanes.

![View of SIMD view in VSCode debug session](/media/simd.gif)

### Search

Click the **search icon** to open a quick filter box.

![Search Mode](/media/search.png)

- Filter by text in any visible field (e.g., thread ID, location).
- Use arrows to navigate between matches.
- Toggle visibility of non-matching rows.

Search affects only the view and does not communicate with the debugger.

### Thread Filtering

Click the **filter icon** to activate advanced filtering.

![Thread Filtering](/media/filter.png)

You can:
- Select thread IDs and SIMD lanes.
- Filter by Work-group, Global/Local IDs.
- Use you own expressions.

Filtering uses the GDB `-thread-filter` command and can take time on large workloads.
For full syntax and usage, click the **help icon** in the panel to open the documentation.

### Choose SIMD Lane
You can choose a new SIMD lane by clicking on it. Choosing a new SIMD lane will show updated information in the SELECTED LANE tab, and extended thread information can be found using the debug console (command `-exec -thread-info`).

![Lane info](/media/lane.gif)

## SIMD lane specific breakpoints
Note that SIMD lane specific breakpoints are saved between sessions, but will be applied only after hitting a regular breakpoint inside the kernel.

There are several ways to set a SIMD lane specific breakpoint:
* Add such a breakpoint by right-clicking on the desired line, selecting "Add Conditional Breakpoint" and "Expression". Then use the commands -break-insert and specify the thread number using the flag -p and SIMD lane using the flag -l:
`-break-insert -p THREADID -l SIMDLANE`
![Right-clicking conditional breakpoint](/media/right-clicking_cbp.gif)

* Use the `Intel oneAPI: Add SIMD lane conditional breakpoint` function at the desired line from the drop-down menu and specify the THREADID and SIMDLANE in format:
`THREADID:SIMDLANE`
![Functional conditional breakpoint](/media/func_cbp.gif)

## Selected lane and Thread info
You can see additional properties in separate tabs while debugging:
* Lane Number - the number of the currently selected lane;
* State - indicates the current status of the lane;
* Work item Global ID - the global ID coordinates of the Work item processed by the current context. Unsigned int vector of size 3, when available. Otherwise, void;
* Work item Local ID - The local ID coordinates of the work item processed by the current context, within its thread's workgroup. Unsigned int vector of size 3, when available.  Otherwise, void;
* Execution Mask - the hex mask encodes for which lanes the breakpoint condition was evaluated to true;
* ID - current thread ID;
* Active Lanes mask - the hex mask of the SIMD lanes which were hit by the breakpoint;
* SIMD Width - the number of working items processed in kernel by a GPU thread.

## Hardware info
You can see your device's info in a separate tab while debugging.

![Hardware info](/media/hwinfo.png)

## Scheduler-locking
Buttons in the debug toolbar provide quick access to turning scheduler-locking on or off for **step** and **continue** flags. Scheduler-locking controls how GDB handles other threads during debugging.

- **step**: When *on*, the scheduler is locked for stepping commands duringnormal execution and record modes.  While stepping, other threads may not preempt the current thread, so that the focus of debugging does not change unexpectedly.  This setting is *off* by default.

- **continue**: When *on*, the scheduler is locked for continuing commands during normal execution and record modes.  For continuing commands other threads may not preempt the current thread.  This setting is *off* by default.

The overall status of scheduler-locking is displayed in the status bar.

![Scheduler-locking info](/media/scheduler.png)

## SIMD Variable Watch
The SIMD Variable Watch functions like the classic Watch panel but displays values for all lanes, making it convenient to compare values without the need for switching between lanes.
Most expressions can be evaluated only for active lanes, however GDB convenience variables are usually available for inactive lanes, too, e.g. $_workitem_global_id or $_workitem_local_id.

![Watch Panel](/media/simdWatch.png)

## GPU Memory Viewing
VS Code's generic debugger now includes a feature for viewing binary data. When a variable supports memory viewing and editing, an inline binary icon appears in the Variables view. Clicking on the icon opens the Hex Editor, allowing to perform operations on the binary data.
This functionality appears in the Variables and Watch panels. Clicking on the icon opens the Hex Editor, in which is possible to inspect conveniently large pieces of data. This functionality enables users to examine the memory space of Intel® GPU kernels.

![Memory Viewing](/media/memView.png)

## Differences Between GDB and GDB-oneapi
To display the differences between these two distributions of GDB:
1. Press `Ctrl+Shift+P ( or View -> Command Palette... )` to open the Command Palette.
2. Type **help** to see help commands.
3. Choose `Intel oneAPI: List gdb-oneapi debugger unique commands (help)`.
4. A new window will open with a list of the differences and links to documentation.
5. For quick access to GDB-oneAPI Online Documentation, see `Intel oneAPI: Open gdb-oneapi debugger online documentation (help)`.

Note that the debug session is started by running a command from this terminal. If characters remain in the terminal, this will make the command incorrect and cause the debugging session to hang.

## Contributing
Install Visual Studio Code (version 1.86, or newer) and open this project within it. You also need `node + yarn`.
- Switch to project root folder.
- `yarn install`
- `code .`

At this point you should be able to run the extension in the "Extension Development Host".

## License
1. This extension is released under the MIT License.


2. oneapi-gdb-debug-0.5.0.vsix\extension\media\userHelp\content.json

    Copyright (c) 2021-2025 Intel Corporation

    Permission is granted to copy, distribute and/or modify this document under the terms of
    the GNU Free Documentation License, Version 1.3 or any later version published by the Free
    Software Foundation; with the Invariant Sections being “Free Software” and “FreeSoftware
    Needs Free Documentation”, with the Front-Cover Texts being “A GNU Manual,”and with the
    Back-Cover Texts as in (a) below.
    (a) The FSF’s Back-Cover Text is: “You are free to copy and modify this GNU Manual.
    Buying copies from GNU Press supports the FSF in developing
    GNU and promoting software freedom.”

Other names and brands may be claimed as the property of others.

## Legal Notice

   Your use of this software and any required dependent software (
   `GDB with GPU Debug Support for Intel® oneAPI Toolkits`) 
   is subject to the terms and conditions of the software license
   agreements for the Software Package, which may also include notices, disclaimers, or
   license terms for third party or open source software included in or with the Software
   Package, and your use indicates your acceptance of all such terms. Please refer to the
   `./third-party-programs*.txt` or other similarly-named text file included with the Software
   Package for additional details.
