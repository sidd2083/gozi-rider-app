import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ChevronRight } from 'lucide-react-native';

interface SlideToConfirmProps {
  label: string;
  color?: string;
  loading?: boolean;
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
}

const TRACK_HEIGHT = 56;
const THUMB_SIZE = 48;
const PADDING = 4;

export const SlideToConfirm: React.FC<SlideToConfirmProps> = ({
  label,
  color = '#0F766E',
  loading = false,
  disabled = false,
  onConfirm,
}) => {
  const [trackWidth, setTrackWidth] = useState(280);
  const translateX = useRef(new Animated.Value(0)).current;
  const maxSlide = Math.max(40, trackWidth - THUMB_SIZE - PADDING * 2);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled && !loading,
      onMoveShouldSetPanResponder: () => !disabled && !loading,
      onPanResponderMove: (_, gestureState) => {
        const x = Math.max(0, Math.min(maxSlide, gestureState.dx));
        translateX.setValue(x);
      },
      onPanResponderRelease: async (_, gestureState) => {
        const threshold = maxSlide * 0.78;
        if (gestureState.dx >= threshold) {
          Animated.spring(translateX, {
            toValue: maxSlide,
            useNativeDriver: true,
          }).start();
          try {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch {
            // ignore
          }
          await onConfirm();
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        } else {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  return (
    <View
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={[
        styles.track,
        { backgroundColor: disabled ? '#CBD5E1' : color },
      ]}
    >
      <Text style={styles.label} numberOfLines={1}>
        {loading ? 'Updating...' : label}
      </Text>

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.thumb,
          {
            transform: [{ translateX }],
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={color} size="small" />
        ) : (
          <ChevronRight size={24} color={color} strokeWidth={2.75} />
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    justifyContent: 'center',
    alignItems: 'center',
    padding: PADDING,
    position: 'relative',
    overflow: 'hidden',
  },
  label: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
    paddingHorizontal: 54,
  },
  thumb: {
    position: 'absolute',
    left: PADDING,
    top: PADDING,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
});
