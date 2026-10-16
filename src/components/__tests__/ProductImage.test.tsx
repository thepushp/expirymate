import React, { useEffect, useState } from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderApp } from '@/test-utils/renderApp';

import { ProductImage } from '../ProductImage';

const URL_A = 'https://images.example/a.jpg';
const URL_B = 'https://images.example/b.jpg';

type Props = React.ComponentProps<typeof ProductImage>;
const control: { set: (p: Props) => void } = { set: () => {} };
function Harness({ initial }: { initial: Props }) {
  const [props, set] = useState(initial);
  useEffect(() => {
    control.set = set;
  }, [set]);
  return <ProductImage {...props} />;
}
const HIDDEN = { includeHiddenElements: true };
const update = (p: Props) => act(async () => control.set(p));

describe('ProductImage', () => {
  it.each([null, '', '   '])('shows only the placeholder when the URL is %j', async (uri) => {
    await renderApp(<ProductImage uri={uri} size={56} testID="img" />);
    expect(screen.queryByTestId('img-image', HIDDEN)).toBeNull();
    expect(screen.getByTestId('img-placeholder', HIDDEN)).toBeTruthy();
  });

  it('renders the picture with the URL, cached, cropped, and keeps the placeholder until it loads', async () => {
    await renderApp(<ProductImage uri={URL_A} size={56} testID="img" />);
    const image = screen.getByTestId('img-image', HIDDEN);
    expect(image.props.source).toEqual({ uri: URL_A, cache: 'force-cache' });
    expect(image.props.resizeMode).toBe('cover');
    expect(screen.getByTestId('img-placeholder', HIDDEN)).toBeTruthy(); // still loading
    await fireEvent(image, 'load');
    expect(screen.queryByTestId('img-placeholder', HIDDEN)).toBeNull();
    expect(screen.getByTestId('img-image', HIDDEN)).toBeTruthy();
  });

  it('falls back to the placeholder when loading fails (offline, HTTP error, bad data)', async () => {
    await renderApp(<ProductImage uri={URL_A} size={56} testID="img" />);
    await fireEvent(screen.getByTestId('img-image', HIDDEN), 'error');
    expect(screen.queryByTestId('img-image', HIDDEN)).toBeNull();
    expect(screen.getByTestId('img-placeholder', HIDDEN)).toBeTruthy();
  });

  it('recovers when given a different URL after a failure, and never shows a stale picture', async () => {
    await renderApp(<Harness initial={{ uri: URL_A, size: 56, testID: 'img' }} />);
    await fireEvent(screen.getByTestId('img-image', HIDDEN), 'error');
    await update({ uri: URL_B, size: 56, testID: 'img' });
    expect(screen.getByTestId('img-image', HIDDEN).props.source.uri).toBe(URL_B);
    await update({ uri: null, size: 56, testID: 'img' });
    expect(screen.queryByTestId('img-image', HIDDEN)).toBeNull();
  });

  it('is decorative unless labels are provided, and uses the matching label per state', async () => {
    const labels = {
      size: 160,
      testID: 'img',
      label: 'Picture of Milk',
      placeholderLabel: 'No picture',
      errorLabel: 'Could not load',
    };
    await renderApp(<Harness initial={{ uri: URL_A, size: 56, testID: 'img' }} />);
    expect(screen.getByTestId('img', HIDDEN).props.accessible).toBe(false);
    await update({ uri: URL_A, ...labels });
    await fireEvent(screen.getByTestId('img-image', HIDDEN), 'load');
    expect(screen.getByLabelText('Picture of Milk')).toBeTruthy();
    await fireEvent(screen.getByTestId('img-image', HIDDEN), 'error');
    expect(screen.getByLabelText('Could not load')).toBeTruthy();
    await update({ uri: null, ...labels });
    expect(screen.getByLabelText('No picture')).toBeTruthy();
  });
});
