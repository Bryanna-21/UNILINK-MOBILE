import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { videoBox } from '../utils/videoLayout';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';

// Replaces the per-post players in the feeds. Problems this addresses:
//  - every video post created its own player the moment it mounted, so a scrolling feed held many
//    decoders at once (black frames, stutter, overlapping sound). Feed videos now start as a
//    poster and only create a player when tapped.
//  - nothing paused a video when the person left the screen or backgrounded the app. Both now pause.
//  - on Android the default surface can render wrongly inside scrolling lists; textureView is used.
// Reels only keep a player for the reel that is on screen.

function useIsPlayable() {
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  return focused && appActive;
}

const surfaceType = Platform.OS === 'android' ? ('textureView' as const) : undefined;

// Tap anywhere on the video to pause or resume.
function PlayingVideo({ uri, style, loop, cover }: { uri: string; style: any; loop: boolean; cover: boolean }) {
  const [paused, setPaused] = useState(false);
  const playable = useIsPlayable();
  const player = useVideoPlayer(uri, (p) => {
    p.loop = loop;
  });

  useEffect(() => {
    if (playable && !paused) player.play();
    else player.pause();
  }, [playable, paused, player]);

  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        // player already released
      }
    };
  }, [player]);

  return (
    <View style={[style, { overflow: 'hidden' }]}>
      <VideoView
        player={player}
        style={{ width: '100%', height: '100%' }}
        contentFit={cover ? 'cover' : 'contain'}
        nativeControls={false}
        surfaceType={surfaceType}
      />
      <Pressable
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}
        onPress={() => setPaused((p) => !p)}
        accessibilityRole="button"
        accessibilityLabel={paused ? 'Play video' : 'Pause video'}
      >
        {paused ? <Text style={{ fontSize: 64, color: 'rgba(255,255,255,0.85)' }}>▶</Text> : null}
      </Pressable>
    </View>
  );
}

// `aspectRatio` is the video's width divided by its height, recorded by the server when it was uploaded. With it the box follows
// the video (portrait ones are tall, wide ones are wide, never more than 70% of the screen). Without it (older posts) the box
// keeps its fixed `height`.
export function FeedVideo({ uri, height, aspectRatio }: { uri: string; height: number; aspectRatio?: number | null }) {
  const { height: screenHeight } = useWindowDimensions();
  const shape = videoBox(aspectRatio, height, screenHeight);
  const [started, setStarted] = useState(false);
  const look = { width: '100%' as const, borderRadius: 8, backgroundColor: '#111111' };
  const box =
    shape.kind === 'shaped'
      ? { ...look, aspectRatio: shape.aspectRatio, maxHeight: shape.maxHeight }
      : { ...look, height: shape.height };

  if (!started) {
    return (
      <TouchableOpacity
        style={[box, { alignItems: 'center', justifyContent: 'center' }]}
        onPress={() => setStarted(true)}
        accessibilityRole="button"
        accessibilityLabel="Play video"
      >
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 22, color: '#111111', marginLeft: 3 }}>▶</Text>
        </View>
      </TouchableOpacity>
    );
  }
  return <PlayingVideo uri={uri} style={box} loop={false} cover={false} />;
}

export function ReelVideo({ uri, active, style }: { uri: string; active: boolean; style: any }) {
  if (!active) return <View style={[style, { backgroundColor: '#000000' }]} />;
  // contain, not cover: the whole video is always visible (cover cropped it and ran past the screen)
  return <PlayingVideo uri={uri} style={style} loop cover={false} />;
}
