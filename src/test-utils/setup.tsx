import '@testing-library/react-native';

jest.mock('expo-router', () => require('./router').expoRouterMock);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-camera', () => require('./camera').expoCameraMock);
jest.mock('@react-native-community/datetimepicker', () => require('./router').datePickerMock);
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  const React = require('react');
  const Ionicons = ({ name }: { name: string }) => React.createElement(Text, null, `icon:${name}`);
  Ionicons.glyphMap = {};
  return { Ionicons };
});
