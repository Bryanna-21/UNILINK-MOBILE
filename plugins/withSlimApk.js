// Makes the Android APK much smaller to download.
//  1. Ships only real phone CPUs (arm64-v8a and armeabi-v7a). x86 and x86_64 are emulator
//     and Chromebook chips; the default build carries all four, which is most of the size.
//  2. Compresses the native libraries inside the APK (smaller download; same app).
// To go smallest (drops phones that only run 32-bit apps, common on cheap handsets),
// remove 'armeabi-v7a' below.
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

const ABIS = ['arm64-v8a', 'armeabi-v7a'];
const MARK = 'unilinkAbiFilters';

module.exports = function withSlimApk(config) {
  config = withAppBuildGradle(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (!src.includes(MARK)) {
      if (!/defaultConfig\s*\{/.test(src)) throw new Error('withSlimApk: defaultConfig block not found');
      cfg.modResults.contents = src.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        // ${MARK}: ship only phone CPUs\n        ndk { abiFilters ${ABIS.map((a) => `'${a}'`).join(', ')} }`
      );
    }
    return cfg;
  });

  return withGradleProperties(config, (cfg) => {
    const setProp = (key, value) => {
      cfg.modResults = cfg.modResults.filter((i) => !(i.type === 'property' && i.key === key));
      cfg.modResults.push({ type: 'property', key, value });
    };
    setProp('expo.useLegacyPackaging', 'true');
    setProp('reactNativeArchitectures', ABIS.join(','));
    return cfg;
  });
};
