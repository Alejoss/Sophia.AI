import { useContext, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Box,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  useTheme,
  Badge,
  Tooltip,
  Menu,
  MenuItem,
  Button,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../context/AuthContext.jsx';
import { useThemeMode } from '../context/ThemeContext.jsx';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { getProfileMenuConfig } from '../profiles/ProfileVerticalNavigation.jsx';
import { mergeMenuConfigs } from '../utils/menuUtils';
import LanguageSwitcher from '../components/LanguageSwitcher';
import '../styles/header.css';

const navLinkSx = {
  color: 'text.primary',
  textDecoration: 'none',
  fontSize: '16px',
  fontWeight: 400,
  px: 2.5,
  py: 0.625,
  borderRadius: '4px',
  '&:hover': {
    color: '#6d28d2',
    bgcolor: '#6d28d21f',
  },
};

const HeaderComp = () => {
  const { t } = useTranslation('nav');
  const { authState } = useContext(AuthContext);
  const { isAuthenticated, user } = authState;
  const { mode, toggleMode } = useThemeMode();
  const { unreadCount } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState(null);
  const location = useLocation();
  const theme = useTheme();

  const labelOf = (item) => (item.labelKey ? t(item.labelKey) : item.label);

  const handleProfileMenuOpen = (event) => {
    setProfileMenuAnchor(event.currentTarget);
  };

  const handleProfileMenuClose = () => {
    setProfileMenuAnchor(null);
  };

  // Check if we're on a profile page
  const isOnProfilePage = location.pathname.includes('/profiles/') && 
                         !location.pathname.includes('/login') && 
                         !location.pathname.includes('/register');

  // Get profile menu configuration if on profile page
  const profileMenuConfig = isOnProfilePage ? getProfileMenuConfig(true, unreadCount) : null;

  // Merge all menu configurations for mobile navigation
  const mobileMenuItems = profileMenuConfig ? 
    mergeMenuConfigs([profileMenuConfig]) : [];

  const handleProfileSectionClick = (section) => {
    // Close mobile menu
    setIsOpen(false);
    
    // Navigate to profile with section parameter
    if (section === 'library') {
      window.location.href = '/content/library_user';
      return;
    }
    // Use the Profile component's section change handler if available
    if (window.handleProfileSectionChange) {
      window.handleProfileSectionChange(section);
    } else {
      // Fallback: update URL and reload
      const currentUrl = new URL(window.location);
      currentUrl.searchParams.set('section', section);
      window.history.pushState({}, '', currentUrl);
      window.location.reload();
    }
  };

  const renderMobileMenuItem = (item) => {
    if (item.type === 'header') {
      return (
        <ListItem key={item.key} sx={{ borderTop: 1, borderColor: 'divider', pt: 2, mt: 2 }}>
          <ListItemText 
            primary={labelOf(item)}
            primaryTypographyProps={{
              fontWeight: 600,
              color: 'text.secondary'
            }}
          />
        </ListItem>
      );
    }

    if (item.type === 'item') {
      return (
        <ListItem 
          key={item.key}
          disablePadding
        >
          <ListItemButton
            onClick={() => handleProfileSectionClick(item.section)}
            sx={{ 
              borderBottom: 1, 
              borderColor: 'divider',
              '&:hover': {
                bgcolor: 'action.hover',
              },
            }}
          >
            <ListItemText
              primary={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {item.icon && <item.icon sx={{ fontSize: 16 }} />}
                  {labelOf(item)}
                  {item.badge && (
                    <Box
                      component="span"
                      sx={{
                        bgcolor: 'error.main',
                        color: 'white',
                        fontSize: '0.75rem',
                        borderRadius: '9999px',
                        px: 1,
                        py: 0.5,
                        ml: 'auto'
                      }}
                    >
                      {item.badge}
                    </Box>
                  )}
                </Box>
              }
            />
          </ListItemButton>
        </ListItem>
      );
    }

    return null;
  };

  const renderNotificationBell = (sx = {}) => {
    if (!isAuthenticated) {
      return null;
    }

    return (
      <Tooltip title={t('notifications')} arrow>
        <IconButton
          component={Link}
          to="/profiles/my_profile?section=notifications"
          aria-label={
            unreadCount > 0
              ? t('notificationsUnread', { count: unreadCount })
              : t('notifications')
          }
          sx={{
            color: 'text.primary',
            ...sx,
          }}
        >
          <Badge
            color="error"
            badgeContent={unreadCount}
            invisible={unreadCount <= 0}
            max={99}
          >
            <NotificationsNoneIcon />
          </Badge>
        </IconButton>
      </Tooltip>
    );
  };

  const renderDarkModeToggle = (sx = {}) => (
    <IconButton
      onClick={toggleMode}
      aria-label="toggle dark mode"
      sx={{
        color: 'text.primary',
        ...sx,
      }}
    >
      {mode === 'dark' ? <Brightness7Icon /> : <Brightness4Icon />}
    </IconButton>
  );
  const navLinks = [
    { to: '/search', labelKey: 'library' },
    { to: '/knowledge_path', labelKey: 'paths' },
    { to: '/content/topics', labelKey: 'topics' },
    { to: '/events', labelKey: 'events' },
  ];

  const guestLinks = [
    { to: '/profiles/login', labelKey: 'login' },
    { to: '/profiles/register', labelKey: 'register' },
  ];

  const mobileAuthLinks = isAuthenticated
    ? [
        { to: '/profiles/my_profile', label: user.username },
        { to: '/content/library_user', labelKey: 'myLibrary' },
        { to: '/messages', labelKey: 'messages' },
        { to: '/profiles/logout', labelKey: 'logout' },
      ]
    : guestLinks;

  return (
    <AppBar 
      position="fixed" 
      sx={{ 
        bgcolor: 'background.paper',
        boxShadow: theme.palette.mode === 'dark' 
          ? '0 2px 4px rgba(0, 0, 0, 0.3), 0 4px 12px rgba(0, 0, 0, 0.2)'
          : '0 2px 4px rgba(6, 17, 118, 0.08), 0 4px 12px rgba(6, 17, 118, 0.08)',
        zIndex: 1000,
      }}
    >
      <Toolbar 
        sx={{ 
          maxWidth: '1200px',
          width: '100%',
          mx: 'auto',
          px: { xs: 2, md: 3 },
          justifyContent: 'space-between',
        }}
      >
        <Box
          component={Link}
          to="/"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            textDecoration: 'none',
            color: 'inherit',
            position: 'relative',
            minWidth: 0,
            flex: '1 1 auto',
          }}
        >
          <Box
            component="img"
            src="/images/logo.png"
            alt={t('logoAlt')}
            sx={{
              height: { xs: '24px', lg: '28px' },
              width: 'auto',
              display: 'block',
              flexShrink: 0,
            }}
          />
          <Typography
            variant="h6"
            component="span"
            sx={{
              fontFamily: 'Inter, system-ui, Avenir, Helvetica, Arial, sans-serif',
              fontWeight: 600,
              fontSize: { xs: '16px', md: '18px' },
              color: 'text.primary',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              minWidth: 0,
            }}
          >
            ACADEMIA BLOCKCHAIN
          </Typography>
        </Box>

        {/* Desktop Navigation */}
        <Box
          sx={{
            display: { xs: 'none', lg: 'flex' },
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          {navLinks.map((link) => (
            <Typography
              key={link.to}
              component={Link}
              to={link.to}
              sx={navLinkSx}
            >
              {labelOf(link)}
            </Typography>
          ))}
          {isAuthenticated ? (
            <>
              <Button
                id="profile-menu-button"
                aria-controls={profileMenuAnchor ? 'profile-menu' : undefined}
                aria-haspopup="true"
                aria-expanded={profileMenuAnchor ? 'true' : undefined}
                onClick={handleProfileMenuOpen}
                endIcon={<KeyboardArrowDownIcon sx={{ fontSize: 18 }} />}
                sx={{
                  ...navLinkSx,
                  textTransform: 'none',
                  minWidth: 0,
                  color: 'text.primary',
                }}
              >
                {user.username}
              </Button>
              <Menu
                id="profile-menu"
                anchorEl={profileMenuAnchor}
                open={Boolean(profileMenuAnchor)}
                onClose={handleProfileMenuClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{
                  list: { 'aria-labelledby': 'profile-menu-button' },
                }}
              >
                <MenuItem
                  component={Link}
                  to="/profiles/my_profile"
                  onClick={handleProfileMenuClose}
                >
                  {t('myProfile')}
                </MenuItem>
                <MenuItem
                  component={Link}
                  to="/content/library_user"
                  onClick={handleProfileMenuClose}
                >
                  {t('myLibrary')}
                </MenuItem>
                <MenuItem
                  component={Link}
                  to="/messages"
                  onClick={handleProfileMenuClose}
                >
                  {t('messages')}
                </MenuItem>
                <MenuItem
                  component={Link}
                  to="/profiles/logout"
                  onClick={handleProfileMenuClose}
                >
                  {t('logout')}
                </MenuItem>
              </Menu>
            </>
          ) : (
            guestLinks.map((link) => (
              <Typography
                key={link.to}
                component={Link}
                to={link.to}
                sx={navLinkSx}
              >
                {labelOf(link)}
              </Typography>
            ))
          )}

          {renderNotificationBell({ ml: 0.5 })}
          <LanguageSwitcher sx={{ ml: 0.5 }} />
          {renderDarkModeToggle({ ml: 0.5 })}
        </Box>

        {/* Mobile: only the bell and the menu button stay in the bar.
            Language and theme live in the drawer so the menu icon cannot be pushed off narrow screens. */}
        <Box sx={{ display: { xs: 'flex', lg: 'none' }, alignItems: 'center', flexShrink: 0 }}>
          {renderNotificationBell()}
          <IconButton
            onClick={() => setIsOpen(!isOpen)}
            aria-label={t('openMenu')}
            sx={{ color: 'text.primary', flexShrink: 0 }}
          >
            <MenuIcon />
          </IconButton>
        </Box>

        {/* Mobile Drawer */}
        <Drawer
          anchor="top"
          open={isOpen}
          onClose={() => setIsOpen(false)}
          sx={{
            display: { xs: 'block', lg: 'none' },
            '& .MuiDrawer-paper': {
              top: '64px',
              bgcolor: 'background.paper',
              boxShadow: theme.palette.mode === 'dark'
                ? '0 4px 12px rgba(0, 0, 0, 0.5)'
                : '0 4px 12px rgba(0, 0, 0, 0.15)',
            },
          }}
        >
          <List sx={{ pt: 0 }}>
            {navLinks.map((link) => (
              <ListItem
                key={link.to}
                component={Link}
                to={link.to}
                onClick={() => setIsOpen(false)}
                sx={{
                  borderBottom: 1,
                  borderColor: 'divider',
                  '&:hover': {
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <ListItemText
                  primary={labelOf(link)}
                  primaryTypographyProps={{
                    fontSize: '14px',
                    color: 'text.primary',
                  }}
                />
              </ListItem>
            ))}
            {mobileMenuItems.map(renderMobileMenuItem)}
            {mobileAuthLinks.map((link) => (
              <ListItem
                key={link.to}
                component={Link}
                to={link.to}
                onClick={() => setIsOpen(false)}
                sx={{
                  borderBottom: 1,
                  borderColor: 'divider',
                  '&:hover': {
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <ListItemText
                  primary={
                    <Typography
                      component="span"
                      sx={{
                        fontSize: '14px',
                        color: 'text.primary',
                      }}
                    >
                      {labelOf(link)}
                    </Typography>
                  }
                />
              </ListItem>
            ))}
            <ListItem
              sx={{
                borderTop: 1,
                borderColor: 'divider',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 2,
              }}
            >
              <ListItemText
                primary={t('language.switch', { ns: 'common' })}
                primaryTypographyProps={{
                  fontSize: '14px',
                  color: 'text.primary',
                }}
              />
              <LanguageSwitcher size="medium" />
            </ListItem>
            {/* Dark Mode Toggle in Mobile Menu */}
            <ListItem disablePadding>
              <ListItemButton
                onClick={() => {
                  toggleMode();
                  setIsOpen(false);
                }}
                sx={{
                  borderTop: 1,
                  borderColor: 'divider',
                  '&:hover': {
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <ListItemText
                  primary={mode === 'dark' ? t('lightMode') : t('darkMode')}
                  primaryTypographyProps={{
                    fontSize: '14px',
                    color: 'text.primary',
                  }}
                />
              </ListItemButton>
            </ListItem>
          </List>
        </Drawer>
      </Toolbar>
    </AppBar>
  );
};

export default HeaderComp;
