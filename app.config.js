// Adds Firebase (needed for notifications on Android) once google-services.json is in the project root.
const fs = require('fs');

module.exports = ({ config }) =>
  fs.existsSync('./google-services.json')
    ? { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } }
    : config;
