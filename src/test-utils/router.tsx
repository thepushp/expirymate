export const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
export const mockParams: Record<string, string> = {};

export function resetRouter() {
  mockRouter.push.mockReset();
  mockRouter.back.mockReset();
  mockRouter.replace.mockReset();
  for (const k of Object.keys(mockParams)) delete mockParams[k];
}

export const expoRouterMock = {
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
  /** Runs the effect when the screen mounts, like focus does for a screen that is already showing. */
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
};

/** What the stubbed native date picker returns when the user "picks" a date. */
export const pickerControl = { next: new Date(2026, 10, 20, 12, 0, 0) };

export const datePickerMock = {
  __esModule: true,
  default: (props: { onChange: (e: unknown, d: Date) => void }) => {
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable
        testID="date-picker-stub"
        onPress={() => props.onChange({ type: 'set' }, pickerControl.next)}
      >
        <Text>pick</Text>
      </Pressable>
    );
  },
  DateTimePickerAndroid: { open: jest.fn() },
};
