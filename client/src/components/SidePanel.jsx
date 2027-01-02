import {
  Drawer,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Typography,
  Box,
  Stack,
} from '@mui/material';
import {
  Trophy,
  ChatCircle,
  Folders,
  Storefront,
  Receipt,
  UserCircle,
  SignOut,
  LockKeyOpen,
  IdentificationBadge,
  ChartLineUp,
  Bank,
  Gauge,
  ChatCenteredText,
  Ticket,
  UserPlus,
  CurrencyDollar,
  // FileArrowUp,
  // Megaphone,
} from '@phosphor-icons/react';

import { useTheme } from '@mui/material/styles';

import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAgent } from '../hooks/useAgent';
import { supabase } from '../utils/supabase';
import { useInboxContext } from '../hooks/useInbox';
import { formatUnread, unreadBadgeSx } from './Conversation';
import { getLeadDemand } from '../utils/query';
import {
  LEAD_DEMAND_KEY,
  NAV_REFRESH_MS,
  needsAttention,
} from '../utils/leadDemand';

const drawerWidth = 220;

// Thin line icons read as editorial beside the serif headings; the active
// item swaps to the filled weight so it stands out without extra colour.
const ICON_SIZE = 17;
const NavIcon = ({ icon: Icon, isActive }) => (
  <Icon size={ICON_SIZE} weight={isActive ? 'fill' : 'thin'} />
);

const SidePanel = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { isAuthenticated } = useSelector((state) => state.user);
  const agent = useAgent();
  const theme = useTheme();
  const { textEnabled, unreadThreads } = useInboxContext();

  const agency = agent?.org_id;

  // Flags ads that are running without enough buyers
  const { data: leadDemand } = useQuery({
    queryKey: LEAD_DEMAND_KEY,
    queryFn: getLeadDemand,
    enabled: Boolean(isAuthenticated) && agent?.role === 'admin',
    refetchInterval: NAV_REFRESH_MS,
    staleTime: NAV_REFRESH_MS,
  });

  const handleItemClick = (path) => {
    if (!path) return;
    if (path.includes('https')) {
      window.open(path, '_blank');
      return;
    }
    navigate(path);
  };

  const handleSignOut = async () => {
    try {
      console.log('Signing out user...');
      await supabase.auth.signOut();
      // Drop the signed-out agent's cached data so the next login on this
      // browser can't see it.
      queryClient.clear();

      navigate('/login');
      console.log('User signed out successfully');
    } catch (error) {
      console.error('Sign-out error:', error);
    }
  };

  const salesItems = [
    // triage inbound texts first, then work the pipeline
    ...(textEnabled
      ? [
          {
            text: 'Inbox',
            icon: ChatCircle,
            path: '/inbox',
            badge: unreadThreads,
          },
        ]
      : []),
    { text: 'Business', icon: Folders, path: '/business' },
    // Hidden: only GSQ leads come through the CRM now, so agents no longer
    // bulk-upload their own. The /bulk-upload route still exists.
    // {
    //   text: 'Bulk Upload',
    //   icon: FileArrowUp,
    //   path: '/bulk-upload',
    // },
  ];

  const managementItems = [
    {
      text: 'Marketplace',
      icon: Storefront,
      path: '/purchase-leads',
    },
    {
      text: 'Billing',
      icon: Receipt,
      path: 'https://billing.stripe.com/p/login/14AdR909SfQz0KedGJ6Ri00',
    },
  ];

  const adminItems = [
    { text: 'Agents', icon: IdentificationBadge, path: '/agents' },
    { text: 'Insights', icon: ChartLineUp, path: '/insights' },
    { text: 'Cash Flow', icon: Bank, path: '/cashflow' },
    {
      text: 'Lead Demand',
      icon: Gauge,
      path: '/lead-demand',
      badge: needsAttention(leadDemand),
    },
    {
      text: 'Review Triage',
      icon: ChatCenteredText,
      path: '/review-triage',
    },
    {
      text: 'Lead Credits',
      icon: Ticket,
      path: '/lead-credits',
    },
    {
      text: 'Access Requests',
      icon: UserPlus,
      path: '/access-requests',
    },
    {
      text: 'Rev Analytics',
      icon: CurrencyDollar,
      path: '/sales-analytics',
    },
    // Hidden for now. The /ad-publish route still exists.
    // {
    //   text: 'Click + Publish',
    //   icon: Megaphone,
    //   path: '/ad-publish',
    // },
  ];

  const authItems = [
    {
      text: 'Profile',
      icon: UserCircle,
      path: '/profile',
    },
    {
      text: 'Sign Out',
      icon: SignOut,
      path: '/login',
      onClick: handleSignOut,
    },
    {
      text: 'Reset Password',
      icon: LockKeyOpen,
      path: '/reset-password',
    },
  ];

  const navItemSx = (isActive, hasPath = true) => ({
    px: 2,
    py: 0.6,
    borderRadius: 1.5,
    cursor: hasPath ? 'pointer' : 'default',
    position: 'relative',
    backgroundColor: isActive ? 'rgba(255,255,255,0.06)' : 'transparent',
    '&:hover': {
      backgroundColor: hasPath ? 'rgba(255,255,255,0.07)' : 'transparent',
    },
    '&::before': isActive
      ? {
          content: '""',
          position: 'absolute',
          left: 0,
          top: '22%',
          height: '56%',
          width: '2px',
          borderRadius: '2px',
          backgroundColor: theme.palette.action.main,
        }
      : {},
  });

  const navIconSx = (isActive) => ({
    minWidth: 28,
    color: isActive ? '#FFFFFF' : 'rgba(255,255,255,0.8)',
  });

  const NavLabel = ({ isActive, children }) => (
    <Typography
      sx={{
        fontSize: '0.8125rem',
        fontWeight: isActive ? 500 : 400,
        letterSpacing: '0.01em',
        color: isActive ? '#FFFFFF' : 'rgba(255,255,255,0.7)',
      }}
    >
      {children}
    </Typography>
  );

  const SectionLabel = ({ children }) => (
    <Typography
      sx={{
        fontSize: '0.66rem',
        fontWeight: 600,
        letterSpacing: '0.12em',
        mb: 0.75,
        px: 2,
        color: 'rgba(255,255,255,0.45)',
      }}
    >
      {children}
    </Typography>
  );

  return (
    <Drawer
      variant='permanent'
      sx={{
        width: drawerWidth,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: drawerWidth,
          boxSizing: 'border-box',
          backgroundColor: theme.palette.primary.main,
          color: theme.palette.text.primary,
          borderRight: '1px solid rgba(255,255,255,0.05)',
        },
      }}
    >
      {/* Brand header */}
      <Box
        sx={{
          px: 3,
          py: 3,
          display: 'flex',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        <Box
          component='img'
          src='/fexdigital-logo-white.svg'
          alt='FEX Digital'
          sx={{ height: 30, width: 'auto', display: 'block', opacity: 1 }}
        />
      </Box>

      <Box height={12} />

      <Box sx={{ px: 2 }}>
        {isAuthenticated && (
          <Stack spacing={2} sx={{ pb: 3 }}>
            <List disablePadding>
              <ListItem
                onClick={() => handleItemClick('/leaderboard')}
                sx={navItemSx(location.pathname === '/leaderboard')}
              >
                <ListItemIcon
                  sx={navIconSx(location.pathname === '/leaderboard')}
                >
                  <NavIcon
                    icon={Trophy}
                    isActive={location.pathname === '/leaderboard'}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <NavLabel isActive={location.pathname === '/leaderboard'}>
                      Leaderboard
                    </NavLabel>
                  }
                />
              </ListItem>
            </List>

            {/* SALES SECTION */}
            <List disablePadding>
              <SectionLabel>SALES</SectionLabel>
              {salesItems.map(({ text, icon, path, badge }) => {
                const isActive =
                  location.pathname === path ||
                  location.pathname.startsWith(`${path}/`);
                return (
                  <ListItem
                    key={text}
                    onClick={() => handleItemClick(path)}
                    sx={navItemSx(isActive)}
                  >
                    <ListItemIcon sx={navIconSx(isActive)}>
                      <NavIcon icon={icon} isActive={isActive} />
                    </ListItemIcon>
                    <ListItemText
                      primary={<NavLabel isActive={isActive}>{text}</NavLabel>}
                    />
                    {badge > 0 && (
                      <Box
                        component='span'
                        aria-label={`${badge} unread`}
                        // inset from the row edge, clear of the hover fill
                        sx={{ ...unreadBadgeSx, ml: 1, mr: 0.25 }}
                      >
                        {formatUnread(badge)}
                      </Box>
                    )}
                  </ListItem>
                );
              })}
            </List>

            {/* MANAGEMENT SECTION */}
            <List disablePadding>
              <SectionLabel>MANAGEMENT</SectionLabel>
              {managementItems.map(({ text, icon, path }) => {
                const isActive =
                  location.pathname === path ||
                  location.pathname.startsWith(`${path}/`);
                return (
                  <ListItem
                    key={text}
                    onClick={() => handleItemClick(path)}
                    sx={navItemSx(isActive, !!path)}
                  >
                    <ListItemIcon sx={navIconSx(isActive)}>
                      <NavIcon icon={icon} isActive={isActive} />
                    </ListItemIcon>
                    <ListItemText
                      primary={<NavLabel isActive={isActive}>{text}</NavLabel>}
                    />
                  </ListItem>
                );
              })}
            </List>

            {/* AUTH SECTION */}
            <List disablePadding>
              <SectionLabel>ACCOUNT</SectionLabel>
              {authItems.map(({ text, icon, path, onClick }) => {
                const isActive =
                  location.pathname === path ||
                  location.pathname.startsWith(`${path}/`);
                return (
                  <ListItem
                    key={text}
                    onClick={onClick ? onClick : () => handleItemClick(path)}
                    sx={navItemSx(isActive, !!path)}
                  >
                    <ListItemIcon sx={navIconSx(isActive)}>
                      <NavIcon icon={icon} isActive={isActive} />
                    </ListItemIcon>
                    <ListItemText
                      primary={<NavLabel isActive={isActive}>{text}</NavLabel>}
                    />
                  </ListItem>
                );
              })}
            </List>

            {/* ADMIN SECTION */}
            {agent?.role === 'admin' && (
              <List disablePadding>
                <SectionLabel>ADMIN</SectionLabel>
                {adminItems.map(({ text, icon, path, badge }) => {
                  const isActive =
                    location.pathname === path ||
                    location.pathname.startsWith(`${path}/`);
                  return (
                    <ListItem
                      key={text}
                      onClick={() => handleItemClick(path)}
                      sx={navItemSx(isActive)}
                    >
                      <ListItemIcon sx={navIconSx(isActive)}>
                        <NavIcon icon={icon} isActive={isActive} />
                      </ListItemIcon>
                      <ListItemText
                        primary={
                          <NavLabel isActive={isActive}>{text}</NavLabel>
                        }
                      />
                      {badge > 0 && (
                        <Box
                          component='span'
                          aria-label={`${badge} running without enough buyers`}
                          sx={{ ...unreadBadgeSx, ml: 1, mr: 0.25 }}
                        >
                          {badge}
                        </Box>
                      )}
                    </ListItem>
                  );
                })}
              </List>
            )}
          </Stack>
        )}
      </Box>

      {/* Footer / Branding */}
      {/* <Stack
        direction='row'
        justifyContent='center'
        alignItems='center'
        sx={{ mt: 'auto', py: 2 }}
      >
        {agency && (
          <Box
            component='img'
            src={`${agency}_logo.png`}
            alt='Logo'
            sx={{ maxWidth: 200 }}
          />
        )}
      </Stack> */}
    </Drawer>
  );
};

export default SidePanel;
