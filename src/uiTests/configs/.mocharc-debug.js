module.exports = {
    timeout: 99999999,
    // grep: "Can hit breakpoint as many times as expected",
    // grep: "Check if current SIMD lane indicator has red background",
    // grep: "Check if 'TargetID' is available",
    // grep: "Check offline help page",
    // grep: "Check online help page",
    // grep: "Check SIMD lanes symbols",
    // grep: "Check threads Id",
    // grep: "Check threads Location",
    // grep: "Debugger Health Checks for oneAPI displays expected info",
    // grep: "Generate 'Debug' launch configuration",
    // grep: "Generate '.*' task",
    // grep: /Install 'C\/C\+\+' extension/,
    // grep: "Install 'Environment Configurator for Intel Software Developer Tools' extension",
    // grep: "Refresh SIMD data",
    // grep: "Scheduler locking continue",
    // grep: "Scheduler locking step",
    // grep: "SIMD variable watch check",
    // grep: /SIMD lane conditional breakpoint \[NativeCommand\] \[Hardware Info Section\]/,
    // grep: /SIMD lane conditional breakpoint \[NativeCommand\] \[oneAPI GPU Threads Section\]/,
    // grep: /SIMD lane conditional breakpoint \[NativeCommand\] \[Selected Lane Section\]/,
    // grep: /SIMD lane conditional breakpoint \[NativeGui\] \[Hardware Info Section\]/,
    // grep: /SIMD lane conditional breakpoint \[NativeGui\] \[oneAPI GPU Threads Section\]/,
    // grep: /SIMD lane conditional breakpoint \[NativeGui\] \[Selected Lane Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdCommand\] \[Hardware Info Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdCommand\] \[oneAPI GPU Threads Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdCommand\] \[Selected Lane Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdGui\] \[Hardware Info Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdGui\] \[oneAPI GPU Threads Section\]/,
    // grep: /SIMD lane conditional breakpoint \[SimdGui\] \[Selected Lane Section\]/,
    reporter: "mocha-multi-reporters",
    reporterOptions: {
        "reporterEnabled": "spec, mocha-junit-reporter",
        "mochaJunitReporterReporterOptions": {
            "mochaFile": "vsCodeUiTestResults.xml"
        }
    }
}