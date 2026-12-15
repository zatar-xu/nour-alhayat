module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      ['module-resolver', {
        root: ['./'],
        alias: {
          '@': './', '@components': './components', '@services': './services',
          '@constants': './constants', '@hooks': './hooks', '@stores': './stores',
          '@types': './types', '@utils': './utils', '@providers': './providers'
        }
      }],
      'react-native-reanimated/plugin'
    ]
  };
};
