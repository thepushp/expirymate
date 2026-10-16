/** Controllable stand-in for expo-camera. It proves our wiring, not real camera hardware. */
export const cameraControl = {
  permission: { granted: true, canAskAgain: true, status: 'granted' } as {
    granted: boolean;
    canAskAgain: boolean;
    status: string;
  },
  requestResult: { granted: true, canAskAgain: true, status: 'granted' },
  requestCalls: 0,
  handler: undefined as ((e: { data: string; type: string }) => void) | undefined,
  props: undefined as Record<string, unknown> | undefined,
  /** Simulates the camera detecting a barcode, if the scanner is currently listening. */
  scan(data: string, type = 'ean13') {
    cameraControl.handler?.({ data, type });
  },
  reset() {
    cameraControl.permission = { granted: true, canAskAgain: true, status: 'granted' };
    cameraControl.requestResult = { granted: true, canAskAgain: true, status: 'granted' };
    cameraControl.requestCalls = 0;
    cameraControl.handler = undefined;
    cameraControl.props = undefined;
  },
};

export const expoCameraMock = {
  CameraView: (props: { onBarcodeScanned?: (e: { data: string; type: string }) => void }) => {
    const React = require('react');
    const { View } = require('react-native');
    cameraControl.handler = props.onBarcodeScanned;
    cameraControl.props = props as unknown as Record<string, unknown>;
    return React.createElement(View, { testID: 'camera-view' });
  },
  useCameraPermissions: () => {
    const React = require('react');
    const [perm, setPerm] = React.useState(cameraControl.permission);
    const request = async () => {
      cameraControl.requestCalls++;
      cameraControl.permission = cameraControl.requestResult;
      setPerm(cameraControl.requestResult);
      return cameraControl.requestResult;
    };
    return [perm, request];
  },
};
