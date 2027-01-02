import { LinkRow } from '../../src/components/LinkRow';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuthStore } from '../../src/store/authStore';
import { postThumb } from '../../src/utils/postThumb';
import { api } from '../../src/api/client';
import { useColors, Radius, Spacing } from '../../src/constants/theme';
import { LoadingSkeletonGrid } from '../../src/components/LoadingSkeleton';
import AvatarLightbox from '../../src/components/AvatarLightbox';

type PostMedia = { url: string; type: 'image' | 'video' | 'document'; publicId?: string };
type ProfilePost = {
  _id: string;
  userId: string;
  title?: string;
  content?: string;
  media?: PostMedia[];
  createdAt?: string;
  likes?: number;
  commentsCount?: number;
  liked?: boolean;
};

type MenuItem = { label: string; route: string };

const extractArray = (res: any): any[] =>
  Array.isArray(res?.data?.data) ? res.data.data : Array.isArray(res?.data?.users) ? res.data.users : [];

export default function ProfileScreen() {
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [followers, setFollowers] = useState<any[]>([]);
  const [following, setFollowing] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'posts' | 'reels' | 'reshared' | 'liked'>('posts');
  const [reshared, setReshared] = useState<ProfilePost[]>([]);
  const [liked, setLiked] = useState<ProfilePost[]>([]);
  const [tabLoading, setTabLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [postsError, setPostsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tabError, setTabError] = useState('');

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    header: {
      height: 52,
      paddingHorizontal: Spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.background,
    },

    headerTitle: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
    },

    menuButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },

    menuLine: {
      width: 22,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.text,
      marginVertical: 2.5,
    },

    cover: {
      width: '100%',
      height: 150,
      backgroundColor: colors.surface,
    },

    coverImage: {
      width: '100%',
      height: '100%',
    },

    profile: {
      alignItems: 'center',
      paddingHorizontal: Spacing.md,
    },

    avatarPencil: {
      position: 'absolute',
      right: -2,
      bottom: 2,
      width: 34,
      height: 34,
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarPencilIcon: { fontSize: 15 },

    avatar: {
      width: 88,
      height: 88,
      borderRadius: Radius.full,
      backgroundColor: colors.primary,
      borderWidth: 4,
      borderColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: -44,
    },

    avatarImage: {
      width: '100%',
      height: '100%',
      borderRadius: Radius.full,
    },

    avatarText: {
      color: colors.white,
      fontSize: 32,
      fontWeight: '800',
    },

    name: {
      marginTop: 8,
      color: colors.text,
      fontSize: 20,
      fontWeight: '800',
    },

    username: {
      marginTop: 2,
      color: colors.textMuted,
      fontSize: 13,
    },

    bio: {
      marginTop: 6,
      color: colors.text,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 18,
      maxWidth: 340,
    },

    academic: {
      marginTop: 5,
      color: colors.textMuted,
      fontSize: 12,
      textAlign: 'center',
    },

    stats: {
      flexDirection: 'row',
      width: '100%',
      justifyContent: 'space-around',
      marginTop: 16,
      marginBottom: 12,
    },

    stat: {
      alignItems: 'center',
      minWidth: 80,
    },

    statValue: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '800',
    },

    statLabel: {
      color: colors.textMuted,
      fontSize: 11,
      marginTop: 3,
    },

    edit: {
      width: '100%',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: Radius.sm,
      paddingVertical: 9,
      alignItems: 'center',
      marginBottom: 14,
    },

    editText: {
      color: colors.text,
      fontWeight: '800',
      fontSize: 13,
    },

    tabs: {
      flexDirection: 'row',
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },

    tab: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
    },

    tabActive: {
      borderBottomWidth: 2,
      borderBottomColor: colors.primary,
      marginBottom: -1,
    },

    tabIcon: {
      color: colors.textMuted,
      fontSize: 17,
      lineHeight: 20,
      marginBottom: 2,
    },

    tabIconActive: {
      color: colors.text,
    },

    tabText: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '700',
    },

    tabTextActive: {
      color: colors.text,
    },

    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },

    tile: {
      width: '33.3333%',
      aspectRatio: 1,
      padding: 1,
    },

    tileInner: {
      flex: 1,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },

    tileImage: {
      width: '100%',
      height: '100%',
    },

    tileText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '700',
      textAlign: 'center',
      padding: 8,
    },

    tileType: {
      color: colors.textMuted,
      fontSize: 9,
      marginBottom: 2,
      textTransform: 'uppercase',
    },

    tileMediaBadge: {
      position: 'absolute',
      top: 7,
      right: 7,
      color: colors.white,
      fontSize: 13,
      fontWeight: '800',
      textShadowColor: 'rgba(0,0,0,0.55)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 2,
    },

    center: {
      alignItems: 'center',
      padding: Spacing.xl,
    },

    muted: {
      color: colors.textMuted,
      textAlign: 'center',
    },

    error: {
      color: colors.danger,
      textAlign: 'center',
      padding: Spacing.md,
    },

    menuPage: {
      flex: 1,
    },

    menuPageHeader: {
      height: 56,
      paddingHorizontal: Spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    menuBackButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },

    menuBackText: {
      color: colors.text,
      fontSize: 34,
      fontWeight: '300',
      lineHeight: 38,
    },

    menuPageTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '800',
    },

    menuHeaderSpacer: {
      width: 40,
    },

    menuPageContent: {
      paddingBottom: Spacing.xl,
    },

    menuPageItem: {
      minHeight: 58,
      paddingHorizontal: Spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },

    menuPageItemText: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
    },

    menuPageChevron: {
      color: colors.textMuted,
      fontSize: 25,
      fontWeight: '300',
    },
  }), [colors]);

  const loadBasic = useCallback(async (silent = false) => {
    const userId = user?.id;
    if (!userId) return;
    if (!silent) {
      setLoading(true);
      setPostsError('');
    }
    // Every request stands on its own. Posts appear the moment they arrive, so one slow or failed
    // request (the follower lists, say) can no longer keep the page on the loading shimmer. If posts
    // themselves fail, a message and a retry button replace the shimmer.
    const postsDone = api
      .get(`/posts/user/${userId}`)
      .then((res) => {
        setPosts(extractArray(res));
        setPostsError('');
      })
      .catch((err: any) => {
        if (!silent) setPostsError(err?.response?.data?.message || 'Could not load posts.');
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
    const others = [
      api
        .get('/auth/me')
        .then((res) => {
          const me = res.data?.user;
          const currentUser = useAuthStore.getState().user;
          if (me && currentUser) setUser({ ...currentUser, ...me });
        })
        .catch(() => {}),
      api.get(`/follow/${userId}/followers`).then((res) => setFollowers(extractArray(res))).catch(() => {}),
      api.get(`/follow/${userId}/following`).then((res) => setFollowing(extractArray(res))).catch(() => {}),
    ];
    await Promise.all([postsDone, ...others]);
  }, [setUser, user?.id]);

  const loadSecondary = useCallback(async (tab: 'reshared' | 'liked') => {
    setTabError('');
    setTabLoading(true);
    try {
      const endpoint = tab === 'reshared' ? `/posts/user/${user?.id}/reshares` : '/posts/liked';
      const res = await api.get(endpoint);
      const items = extractArray(res) as ProfilePost[];
      if (tab === 'reshared') setReshared(items);
      else setLiked(items);
    } catch (err: any) {
      setTabError(err?.response?.data?.message || `Could not load ${tab} right now.`);
    } finally {
      setTabLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { loadBasic(); }, [loadBasic]);
  useFocusEffect(useCallback(() => { loadBasic(true); }, [loadBasic]));

  useEffect(() => {
    if (activeTab === 'reshared' || activeTab === 'liked') loadSecondary(activeTab);
  }, [activeTab, loadSecondary]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadBasic(true);
    if (activeTab === 'reshared' || activeTab === 'liked') await loadSecondary(activeTab);
    setRefreshing(false);
  };

  // Admin Tools: the admin dashboard exists as a hidden tab but nothing linked to it, so admins
  // had no way in. Shown only to admin and superadmin accounts.
  const isAdminRole = ['admin', 'superadmin'].includes(String(user?.role));
  const menuItems: MenuItem[] = [
    ...(isAdminRole ? [{ label: 'Admin Tools', route: '/(tabs)/admin-dashboard' }] : []),
    ...(user?.role === 'lecturer' ? [{ label: 'Lecturer Tools', route: '/(tabs)/lecturer-dashboard' }] : []),
    ...(user?.role === 'student' || user?.role === 'lecturer' ? [{ label: 'School Timetable', route: '/school-timetable' }] : []),
    { label: 'Following & Followers', route: '/profile/following' },
    { label: 'Find People', route: '/people' },
    { label: 'Achievements & Portfolio', route: '/profile/achievements' },
    { label: 'Hidden Posts', route: '/profile/hidden' },
    { label: 'Settings', route: '/settings' },
  ];

  // Each tab shows only its own kind, like Instagram: Posts holds text, photos and files,
  // Reels holds only the videos (a video post is never in Posts). Reshared and Liked are collections
  // and show whatever was reshared or liked.
  const isVideoPost = (post: ProfilePost) => !!post.media?.some((m) => m.type === 'video');
  const items =
    activeTab === 'posts'
      ? posts.filter((p) => !isVideoPost(p))
      : activeTab === 'reels'
        ? posts.filter(isVideoPost)
        : activeTab === 'reshared'
          ? reshared
          : liked;

  return (
    <View style={styles.container}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />} contentContainerStyle={{ paddingBottom: Spacing.xl }}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Me</Text>
          <TouchableOpacity style={styles.menuButton} onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="Open profile menu">
            <View accessible accessibilityRole="image" accessibilityLabel="Profile menu">
              <View style={styles.menuLine} />
              <View style={styles.menuLine} />
              <View style={styles.menuLine} />
            </View>
          </TouchableOpacity>
        </View>
        <View style={styles.cover}>{user?.coverUrl ? <Image source={{ uri: user.coverUrl }} style={styles.coverImage} resizeMode="cover" /> : null}</View>
        <View style={styles.profile}>
          <View>
            <TouchableOpacity onPress={() => setPhotoOpen(true)} accessibilityRole="button" accessibilityLabel="See your profile photo full size">
              <View style={styles.avatar}>{user?.avatarUrl ? <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{user?.name?.charAt(0)?.toUpperCase() || '?'}</Text>}</View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.avatarPencil}
              onPress={() => router.push('/profile/edit' as any)}
              accessibilityRole="button"
              accessibilityLabel="Edit your profile and photo"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.avatarPencilIcon}>🖊️</Text>
            </TouchableOpacity>
          </View>
          <AvatarLightbox visible={photoOpen} name={user?.name} uri={user?.avatarUrl} onClose={() => setPhotoOpen(false)} />
          <Text style={styles.name}>{user?.name || 'Unknown'}</Text>
          {user?.username ? <Text style={styles.username}>@{user.username}</Text> : null}
          {user?.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}
          {user?.programme ? (
            <Text style={styles.academic}>
              {user.programme}
              {user.yearOfStudy ? ` • Year ${user.yearOfStudy}` : ''}
            </Text>
          ) : null}
          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.statValue}>{posts.length}</Text><Text style={styles.statLabel}>Posts</Text></View>
            <TouchableOpacity style={styles.stat} onPress={() => router.push('/profile/following' as any)}><Text style={styles.statValue}>{followers.length}</Text><Text style={styles.statLabel}>Followers</Text></TouchableOpacity>
            <TouchableOpacity style={styles.stat} onPress={() => router.push('/profile/following' as any)}><Text style={styles.statValue}>{following.length}</Text><Text style={styles.statLabel}>Following</Text></TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.edit} onPress={() => router.push('/profile/edit')} accessibilityRole="button"><Text style={styles.editText}>Edit Profile</Text></TouchableOpacity>
          {user?.id ? <LinkRow path={`/user/${user.id}`} /> : null}
        </View>
        <View style={styles.tabs}>
          {(['posts', 'reels', 'reshared', 'liked'] as const).map((tab) => {
            const icon = tab === 'posts' ? '▦' : tab === 'reels' ? '▶' : tab === 'reshared' ? '↻' : '♡';
            const label = tab === 'posts' ? 'Posts' : tab === 'reels' ? 'Reels' : tab === 'reshared' ? 'Reshared' : 'Liked';

            return (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, activeTab === tab && styles.tabActive]}
                onPress={() => setActiveTab(tab)}
                accessibilityRole="button"
                accessibilityLabel={label}
              >
                <Text style={[styles.tabIcon, activeTab === tab && styles.tabIconActive]}>{icon}</Text>
                <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {loading || tabLoading ? <LoadingSkeletonGrid rows={3} columns={3} /> : activeTab === 'posts' && postsError && posts.length === 0 ? <View style={styles.center}><Text style={styles.error}>{postsError}</Text><TouchableOpacity onPress={() => loadBasic()} accessibilityRole="button" accessibilityLabel="Try loading posts again"><Text style={{ color: colors.primary, fontWeight: '700', marginTop: 8 }}>Try again</Text></TouchableOpacity></View> : tabError ? <Text style={styles.error}>{tabError}</Text> : items.length === 0 ? <View style={styles.center}><Text style={styles.muted}>{activeTab === 'posts' ? 'No posts yet.' : activeTab === 'reels' ? 'No videos yet.' : activeTab === 'reshared' ? 'No reshares yet.' : 'No liked posts yet.'}</Text></View> : (
          <View style={styles.grid}>
            {items.map((post) => {
              const image = postThumb(post.media);
              const video = post.media?.some((m) => m.type === 'video');
              const isDocument = post.media?.some((m) => m.type === 'document');

              return (
                <TouchableOpacity
                  key={post._id}
                  style={styles.tile}
                  onPress={() => router.push(`/post/${post._id}` as any)}
                  accessibilityRole="button"
                >
                  <View style={styles.tileInner}>
                    {image ? (
                      <Image
                        source={{ uri: image }}
                        style={styles.tileImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <>
                        <Text style={styles.tileType}>{isDocument ? 'Document' : video ? 'Video' : post.title ? 'Post' : 'Text'}</Text>
                        <Text numberOfLines={5} style={styles.tileText}>
                          {post.title || post.content || (post.media?.[0] as any)?.originalName || 'Post'}
                        </Text>
                      </>
                    )}

                    {video ? <Text style={styles.tileMediaBadge}>▶</Text> : null}
                    {isDocument ? <Text style={styles.tileMediaBadge}>📄</Text> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
      <Modal
  visible={menuOpen}
  animationType="slide"
  onRequestClose={() => setMenuOpen(false)}
>
  <View style={[styles.menuPage, { backgroundColor: colors.background }]}>
    <View style={styles.menuPageHeader}>
      <TouchableOpacity
        style={styles.menuBackButton}
        onPress={() => setMenuOpen(false)}
        accessibilityRole="button"
        accessibilityLabel="Close profile menu"
      >
        <Text style={styles.menuBackText}>‹</Text>
      </TouchableOpacity>

      <Text style={styles.menuPageTitle}>Me</Text>

      <View style={styles.menuHeaderSpacer} />
    </View>

    <ScrollView
      contentContainerStyle={styles.menuPageContent}
      showsVerticalScrollIndicator={false}
    >
      {menuItems.map((item) =>
        <TouchableOpacity
          key={item.label}
          style={styles.menuPageItem}
          onPress={() => {
            setMenuOpen(false);
            router.push(item.route as any);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.menuPageItemText}>{item.label}</Text>
          <Text style={styles.menuPageChevron}>›</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  </View>
</Modal>
    </View>
  );
}
