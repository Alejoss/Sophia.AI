import React, { useEffect, useState, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateLocales } from '../hooks/useDateLocales';
import { AuthContext } from '../context/AuthContext';
import { fetchThreads } from '../api/messagesApi';
import { asMessageList } from './messageList';
import { 
    Box, 
    List, 
    ListItem, 
    ListItemText, 
    ListItemAvatar, 
    Avatar, 
    Typography, 
    Paper, 
    CircularProgress,
    Divider,
    InputBase,
    IconButton
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';

const ThreadList = ({ onThreadSelect }) => {
    const { t } = useTranslation('messages');
    const { intl } = useDateLocales();
    const [threads, setThreads] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const { authState } = useContext(AuthContext);
    const currentUser = authState?.user ?? null;

    useEffect(() => {
        const loadThreads = async () => {
            try {
                const response = await fetchThreads();
                setThreads(asMessageList(response?.data));
                setError(null);
            } catch (err) {
                console.error('Error loading threads:', err);
                setError(t('list.loadFailed'));
            } finally {
                setLoading(false);
            }
        };
        loadThreads();
    }, [t]);

    const getOtherParticipant = (thread) => {
        const first = thread?.participant1;
        const second = thread?.participant2;
        if (!first && !second) return null;
        if (!currentUser || first?.id == null) return second || first || null;
        return Number(first.id) === Number(currentUser.id) ? (second || null) : first;
    };

    const filteredThreads = threads.filter(thread => {
        const otherUser = getOtherParticipant(thread);
        const name = typeof otherUser?.username === 'string' ? otherUser.username : '';
        return otherUser && name.toLowerCase().includes(searchQuery.toLowerCase());
    });

    if (loading) return (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <CircularProgress />
        </Box>
    );

    if (error) return (
        <Box sx={{ p: 3 }}>
            <Typography color="error">{error}</Typography>
        </Box>
    );

    return (
        <Box sx={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
        }}>
            {/* Header */}
            <Box sx={{ flexShrink: 0, p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="h6" sx={{ mb: 2 }}>{t('list.title')}</Typography>
                <Paper
                    component="form"
                    noValidate
                    onSubmit={(e) => e.preventDefault()}
                    sx={{ p: '2px 4px', display: 'flex', alignItems: 'center' }}
                >
                    <InputBase
                        sx={{ ml: 1, flex: 1 }}
                        placeholder={t('list.searchPlaceholder')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        inputProps={{ 'aria-label': t('list.searchPlaceholder') }}
                    />
                    <IconButton type="submit" sx={{ p: '10px' }} aria-label={t('list.searchAria')}>
                        <SearchIcon />
                    </IconButton>
                </Paper>
            </Box>

            {/* Thread List */}
            <List sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
                {!filteredThreads || filteredThreads.length === 0 ? (
                    <ListItem>
                        <ListItemText 
                            primary={t('list.noneFound')}
                            secondary={searchQuery ? t('list.tryDifferent') : t('list.noneYet')}
                        />
                    </ListItem>
                ) : (
                    filteredThreads.map((thread, index) => {
                        const otherUser = getOtherParticipant(thread);
                        if (!otherUser) return null;
                        
                        return (
                            <React.Fragment key={`thread-${thread.id}-${index}`}>
                                <ListItem 
                                    onClick={() => {
                                        if (otherUser.id == null) return;
                                        onThreadSelect(otherUser.id);
                                    }}
                                    sx={{
                                        '&:hover': {
                                            backgroundColor: 'action.hover'
                                        },
                                        cursor: 'pointer'
                                    }}
                                >
                                    <ListItemAvatar>
                                        <Avatar src={otherUser.profile_picture}>
                                            {(otherUser.username || '?').charAt(0).toUpperCase()}
                                        </Avatar>
                                    </ListItemAvatar>
                                    <ListItemText
                                        primary={otherUser.username}
                                        secondary={
                                            thread.last_message ? (
                                                <>
                                                    <Typography
                                                        component="span"
                                                        variant="body2"
                                                        color="text.primary"
                                                        sx={{ 
                                                            display: 'block',
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                            whiteSpace: 'nowrap'
                                                        }}
                                                    >
                                                        {typeof thread.last_message.text === 'string' ? thread.last_message.text : ''}
                                                    </Typography>
                                                    <Typography
                                                        component="span"
                                                        variant="caption"
                                                        color="text.secondary"
                                                    >
                                                        {thread.last_message.timestamp
                                                            ? new Date(thread.last_message.timestamp).toLocaleString(intl)
                                                            : ''}
                                                    </Typography>
                                                </>
                                            ) : t('list.noMessages')
                                        }
                                    />
                                </ListItem>
                                {index < filteredThreads.length - 1 && <Divider />}
                            </React.Fragment>
                        );
                    })
                )}
            </List>
        </Box>
    );
};

export default ThreadList; 