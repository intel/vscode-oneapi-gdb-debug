const tests = [
    // /Can hit breakpoint as many times as expected/,
    // /Scheduler locking continue/,
    // /Scheduler locking step/,
    // /Debugger Health Checks for oneAPI displays expected info/,
    // /Check offline help page/,
    // /Check online help page/,
    // /Generate 'Debug' launch configuration/,
    // /Install 'Environment Configurator for Intel Software Developer Tools' extension/,
    // /Install 'C\/C\+\+' extension/,
    // /Check if current SIMD lane indicator has red background/,
    // /Check if 'TargetID' is available/,
    // /Check SIMD lanes symbols/,
    // /Check threads Id/,
    // /Check threads Location/,
    // /Generate '.*' task/,
    // /Refresh SIMD data/,
    // /SIMD variable watch check/,
    // /SIMD lane conditional breakpoint \[NativeCommand\] \[Hardware Info Section\]/,
    // /SIMD lane conditional breakpoint \[NativeCommand\] \[oneAPI GPU Threads Section\]/,
    // /SIMD lane conditional breakpoint \[NativeCommand\] \[Selected Lane Section\]/,
    // /SIMD lane conditional breakpoint \[NativeGui\] \[Hardware Info Section\]/,
    // /SIMD lane conditional breakpoint \[NativeGui\] \[oneAPI GPU Threads Section\]/,
    // /SIMD lane conditional breakpoint \[NativeGui\] \[Selected Lane Section\]/,
    // /SIMD lane conditional breakpoint \[SimdCommand\] \[Hardware Info Section\]/,
    // /SIMD lane conditional breakpoint \[SimdCommand\] \[oneAPI GPU Threads Section\]/,
    // /SIMD lane conditional breakpoint \[SimdCommand\] \[Selected Lane Section\]/,
    // /SIMD lane conditional breakpoint \[SimdGui\] \[Hardware Info Section\]/,
    // /SIMD lane conditional breakpoint \[SimdGui\] \[oneAPI GPU Threads Section\]/,
    // /SIMD lane conditional breakpoint \[SimdGui\] \[Selected Lane Section\]/
]

module.exports = {
    grep: tests.map(r => r.source).join("|"),
    timeout: 99999999,
    reporter: "mocha-multi-reporters",
    reporterOptions: {
        "reporterEnabled": "spec, xunit",
        "xunitReporterOptions": {
            "output": "vsCodeUiTestResults.xml"
        }
    }
}