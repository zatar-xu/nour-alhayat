const { withProjectBuildGradle } = require('@expo/config-plugins');

module.exports = function withAudioEffectsAndroid(config) {
  return withProjectBuildGradle(config, (project) => {
    if (project.modResults.language !== 'groovy') return project;
    const marker = '// nour-alhayat-audio-effects';
    if (!project.modResults.contents.includes(marker)) {
      project.modResults.contents = `${marker}\next.kotlinVersion = "2.4.20"\next.compileSdkVersion = 36\next.minSdkVersion = 24\n${project.modResults.contents}`;
    }
    return project;
  });
};
