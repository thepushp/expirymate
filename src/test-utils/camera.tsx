/* eslint-disable react-hooks/immutability, react-hooks/refs -- a test double that records how it was used */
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
  /** Photo capture (used by the expiry scanner). */
  pictureUri: 'file:///cache/Camera/photo.jpg',
  pictureError: null as Error | null,
  pictures: 0,
  pictureOptions: [] as unknown[],
  /** Barcodes "found" when a captured or chosen photo is scanned. */
  photoBarcodes: [] as { data: string; type: string }[],
  photoBarcodeError: null as Error | null,
  photoScans: [] as string[],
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
    cameraControl.pictureUri = 'file:///cache/Camera/photo.jpg';
    cameraControl.pictureError = null;
    cameraControl.pictures = 0;
    cameraControl.pictureOptions = [];
    cameraControl.photoBarcodes = [];
    cameraControl.photoBarcodeError = null;
    cameraControl.photoScans = [];
  },
};

const CameraViewMock = (props: {
  onBarcodeScanned?: (e: { data: string; type: string }) => void;
  ref?: unknown;
}) => {
  const React = require('react');
  const { View } = require('react-native');
  React.useImperativeHandle(props.ref, () => ({
    takePictureAsync: async (options?: unknown) => {
      cameraControl.pictures++;
      cameraControl.pictureOptions.push(options);
      if (cameraControl.pictureError) throw cameraControl.pictureError;
      return { uri: cameraControl.pictureUri, width: 3000, height: 4000 };
    },
  }));
  cameraControl.handler = props.onBarcodeScanned;
  cameraControl.props = props as unknown as Record<string, unknown>;
  return React.createElement(View, { testID: 'camera-view' });
};
const scanFromURLAsync = async (uri: string) => {
  cameraControl.photoScans.push(uri);
  if (cameraControl.photoBarcodeError) throw cameraControl.photoBarcodeError;
  return cameraControl.photoBarcodes;
};

export const expoCameraMock = {
  CameraView: CameraViewMock,
  scanFromURLAsync,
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
