// Windows only: the default CMake 3.22.1 ships ninja 1.10, which cannot handle the long
// paths React Native's C++ build produces ("ninja: error: mkdir(...): No such file or directory").
// CMake 3.31+ ships a long-path-aware ninja. Linux/macOS builds (e.g. GitHub Actions) are untouched.
const { withAppBuildGradle } = require('expo/config-plugins');

const CMAKE_VERSION = '3.31.6';

module.exports = function withWindowsCmake(config) {
  if (process.platform !== 'win32') return config;
  return withAppBuildGradle(config, (cfg) => {
    const marker = '// withWindowsCmake';
    if (!cfg.modResults.contents.includes(marker)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /\nandroid\s*\{/,
        `\nandroid {\n    ${marker}\n    externalNativeBuild { cmake { version "${CMAKE_VERSION}" } }`,
      );
    }
    return cfg;
  });
};
