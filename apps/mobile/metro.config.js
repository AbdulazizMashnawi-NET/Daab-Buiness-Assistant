// The app stays outside the npm workspace (its React version differs from the web's), but shares
// the web app's pure TypeScript: strings, types and models. Never import a file that imports React.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../web/src')];
// Resolve every package from this app, so shared files can never pull in the web's React.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
