import { useEffect, useRef, useState } from 'react';
import { View, Animated, AccessibilityInfo } from 'react-native';

// Three dots that hop one after another, like the messaging apps people already know. Anyone who has asked their phone to
// reduce motion gets three still dots instead.
export function TypingDots({ color }: { color: string }) {
  const dots = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) setReduceMotion(!!enabled);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const loops = dots.map((value, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(value, { toValue: 1, duration: 280, useNativeDriver: true }),
          Animated.timing(value, { toValue: 0, duration: 280, useNativeDriver: true }),
          Animated.delay((2 - i) * 160 + 200),
        ])
      )
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [dots, reduceMotion]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 18, gap: 5 }}>
      {dots.map((value, i) => (
        <Animated.View
          key={i}
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: color,
            opacity: reduceMotion ? 0.7 : value.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: reduceMotion ? [] : [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
          }}
        />
      ))}
    </View>
  );
}
