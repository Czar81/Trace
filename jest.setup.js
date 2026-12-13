// Runs before every Jest test file (setupFiles in jest.config.js).
// Mocks listed here apply to every test, so test files only mock what is specific to them.

// AsyncStorage keeps data in memory, fresh for each test file. Seed it with seedStorage from src/test-utils.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Native modules that cannot load under Jest. Screen and component tests need them stubbed.
require('react-native-gesture-handler/jestSetup');
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));
// The real draggable list drives its layout through Reanimated and loops forever on the mock.
// Render it as a plain list: rows still get a drag() callback, so reordering by long press is testable.
jest.mock('react-native-draggable-flatlist', () => {
  const React = require('react');
  const { ScrollView, View } = require('react-native');
  const List = ({ data, renderItem, keyExtractor, onDragEnd }) =>
    React.createElement(
      View,
      null,
      (data ?? []).map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: keyExtractor ? keyExtractor(item, index) : String(index) },
          renderItem({ item, getIndex: () => index, drag: () => onDragEnd?.({ data, from: index, to: index }), isActive: false }),
        ),
      ),
    );
  const Pass = ({ children }) => children;
  return {
    __esModule: true,
    default: List,
    NestableDraggableFlatList: List,
    NestableScrollContainer: ScrollView,
    ScaleDecorator: Pass,
    OpacityDecorator: Pass,
    ShadowDecorator: Pass,
  };
});
