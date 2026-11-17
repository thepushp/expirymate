import '@testing-library/react-native';

import { autoScanConfig } from '@/features/scan/autoScan';

// Hands-free reading is off unless a test turns it on, so other tests stay deterministic.
beforeEach(() => {
  autoScanConfig.enabled = false;
  autoScanConfig.intervalMs = 5;
  autoScanConfig.maxFrames = 40;
  autoScanConfig.idleFrames = 8;
  autoScanConfig.maxFailures = 3;
});

jest.mock('expo-router', () => require('./router').expoRouterMock);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-camera', () => require('./camera').expoCameraMock);
jest.mock('@react-native-ml-kit/text-recognition', () => require('./ocr').mlKitMock);
jest.mock('expo-image-picker', () => require('./ocr').imagePickerMock);
jest.mock('@/services/ocr/tempImage', () => require('./ocr').tempImageMock);
jest.mock('@react-native-community/datetimepicker', () => require('./router').datePickerMock);
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  const React = require('react');
  const Ionicons = ({ name }: { name: string }) => React.createElement(Text, null, `icon:${name}`);
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
