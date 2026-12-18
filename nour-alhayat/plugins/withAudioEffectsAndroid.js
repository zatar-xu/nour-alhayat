const { withProjectBuildGradle, withGradleProperties } = require('@expo/config-plugins');

module.exports = function withAudioEffectsAndroid(config) {
  config = withGradleProperties(config, (project) => {
    const properties = project.modResults;
    const kotlin = properties.find((item) => item.type === 'property' && item.key === 'android.kotlinVersion');
    if (kotlin) kotlin.value = '2.4.20';
    else properties.push({ type: 'property', key: 'android.kotlinVersion', value: '2.4.20' });
    return project;
  });
  return withProjectBuildGradle(config, (project) => {
    if (project.modResults.language !== 'groovy') return project;
    const marker = '// nour-alhayat-audio-effects';
    if (!project.modResults.contents.includes(marker)) {
      project.modResults.contents = `${marker}\next.kotlinVersion = "2.4.20"\next.compileSdkVersion = 36\next.minSdkVersion = 24\n${project.modResults.contents}`;
    }
    return project;
  });
};
