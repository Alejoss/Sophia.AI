import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import i18n from './i18n';
import DocumentLanguage from './components/DocumentLanguage';
import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationsProvider } from './context/NotificationsContext.jsx';
import { ThemeProvider, useThemeMode } from './context/ThemeContext.jsx';
import GoogleOAuthInitializer from './components/GoogleOAuthInitializer';
import MetaPixelTracker from './components/MetaPixelTracker';
import GoogleAnalyticsTracker from './components/GoogleAnalyticsTracker';
import ProtectedRoute from './components/ProtectedRoute';

import Home from './generalComponents/BrandHome.jsx';
import HowItWorksGuide from './generalComponents/HowItWorksGuide.jsx';
import Maintenance from './generalComponents/Maintenance.jsx';
import NotFound from './generalComponents/NotFound.jsx';
import NewsletterSubscribe from './generalComponents/NewsletterSubscribe.jsx';
import ClubDeLectura from './generalComponents/ClubDeLectura.jsx';
import RealHistoriaBitcoinLanding from './courses/RealHistoriaBitcoinLanding.jsx';
import RealHistoriaBitcoinCheckout from './courses/RealHistoriaBitcoinCheckout.jsx';
import PayphoneResultPage from './payments/PayphoneResultPage.jsx';
import CompletarCuenta from './profiles/CompletarCuenta.jsx';
import BookClubLayout from './bookClubs/BookClubLayout.jsx';
import BookClubOverview from './bookClubs/BookClubOverview.jsx';
import BookClubMissions from './bookClubs/BookClubMissions.jsx';
import BookClubCommunity from './bookClubs/BookClubCommunity.jsx';
import BookClubInvestigation from './bookClubs/BookClubInvestigation.jsx';
import BookClubIntroduction from './bookClubs/BookClubIntroduction.jsx';
import DiscussionQuestionsList from './bookClubs/DiscussionQuestionsList.jsx';
import DiscussionQuestionDetail from './bookClubs/DiscussionQuestionDetail.jsx';
import BookClubMeetings from './bookClubs/BookClubMeetings.jsx';
import CourseAulaLayout from './courses/aula/CourseAulaLayout.jsx';
import CourseAulaOverview from './courses/aula/CourseAulaOverview.jsx';
import CourseAulaMissions from './courses/aula/CourseAulaMissions.jsx';
import CourseAulaForum, { CourseAulaForumQuestion } from './courses/aula/CourseAulaForum.jsx';
import CourseAulaCommunity from './courses/aula/CourseAulaCommunity.jsx';
import CourseAulaInvestigation from './courses/aula/CourseAulaInvestigation.jsx';
import CourseAulaMeetings from './courses/aula/CourseAulaMeetings.jsx';
import BookClubAdminLayout from './bookClubs/admin/BookClubAdminLayout.jsx';
import BookClubAdminGeneral from './bookClubs/admin/BookClubAdminGeneral.jsx';
import BookClubAdminConnections from './bookClubs/admin/BookClubAdminConnections.jsx';
import BookClubAdminMissions from './bookClubs/admin/BookClubAdminMissions.jsx';
import BookClubAdminMeetings from './bookClubs/admin/BookClubAdminMeetings.jsx';
import BookClubAdminQuestions from './bookClubs/admin/BookClubAdminQuestions.jsx';
import BookClubAdminMembers from './bookClubs/admin/BookClubAdminMembers.jsx';
import ProgramsDashboard from './generalComponents/ProgramsDashboard.jsx';
import CourseAdminLayout from './courses/admin/CourseAdminLayout.jsx';
import CourseAdminGeneral from './courses/admin/CourseAdminGeneral.jsx';
import CourseAdminConnections from './courses/admin/CourseAdminConnections.jsx';
import CourseAdminMeetings from './courses/admin/CourseAdminMeetings.jsx';
import CourseAdminQuestions from './courses/admin/CourseAdminQuestions.jsx';
import MainLayout from './layouts/MainLayout.jsx';
import ProfilePageLayout from './layouts/ProfilePageLayout.jsx';
import Profile from './profiles/Profile.jsx';
import EditProfile from './profiles/EditProfile.jsx';
import Bookmarks from './profiles/Bookmarks.jsx';
import Certificates from './profiles/Certificates.jsx';
import CertificateRequests from './profiles/CertificateRequests.jsx';

import Login from './profiles/Login.jsx';
import LoginSuccessful from './profiles/LoginSuccessful.jsx';
import Logout from './profiles/Logout.jsx';
import Register from './profiles/Register.jsx';
import ForgotPassword from './profiles/ForgotPassword.jsx';
import PasswordResetConfirm from './profiles/PasswordResetConfirm.jsx';
import Welcome from './profiles/Welcome.jsx';
import TokenBuyPage from './profiles/TokenBuyPage.jsx';
import LibraryUploadContent from './content/LibraryUploadContent.jsx';
import LibraryFolderUpload from './content/LibraryFolderUpload.jsx';
import LibraryUser from './content/LibraryUser.jsx';
import CollectionsUser from './content/CollectionsUser.jsx';
import SharedCollections from './content/SharedCollections.jsx';
import CreateCollectionForm from './content/CreateCollectionForm.jsx';
import Collection from './content/Collection.jsx';
import CollectionEditContent from './content/CollectionEditContent.jsx';
import ContentDetailsTopic from './content/ContentDetailsTopic';
import ContentDetailsLibrary from './content/ContentDetailsLibrary';
import ContentDetailsSearch from './content/ContentDetailsSearch';
import ContentTranscriptPage from './content/ContentTranscriptPage';
import TopicCreationForm from './topics/TopicCreationForm';
import TopicEdit from './topics/TopicEdit';
import TopicList from './topics/TopicList';
import TopicAddContent from './topics/TopicAddContent';
import TopicEditContent from './topics/TopicEditContent';
import TopicDetail from './topics/TopicDetail';
import TopicContentMediaType from './topics/TopicContentMediaType';
import TopicContentSuggestionsPage from './topics/TopicContentSuggestionsPage';
import TopicTimelineEntryPage from './topics/timeline/TopicTimelineEntryPage';
import TopicTimelineEntrySuggestionPage from './topics/timeline/TopicTimelineEntrySuggestionPage';
import TopicTimelineEntryContentSuggestionPage from './topics/timeline/TopicTimelineEntryContentSuggestionPage';
import ContentProfileEdit from './content/ContentProfileEdit.jsx';
import KnowledgePathCreationForm from './knowledgePaths/KnowledgePathCreationForm';
import KnowledgePathEdit from './knowledgePaths/KnowledgePathEdit';
import KnowledgePathList from './knowledgePaths/KnowledgePathList';
import KnowledgePathDetail from './knowledgePaths/KnowledgePathDetail';
import FundingList from './funding/FundingList';
import FundingCreate from './funding/FundingCreate';
import FundingDetail from './funding/FundingDetail';
import FundingEdit from './funding/FundingEdit';
import FundingGuide from './funding/FundingGuide';

import QuizForm from './quizzes/QuizForm';
import NodeCreate from './knowledgePaths/NodeCreate';
import NodeEdit from './knowledgePaths/NodeEdit';
import NodeDetail from './knowledgePaths/NodeDetail';
import Quiz from './quizzes/Quiz';
import PublicationCreationForm from './publications/PublicationCreationForm';
import PublicationEditForm from './publications/PublicationEditForm';
import PublicationDetail from './publications/PublicationDetail';
import MainSearch from './generalComponents/MainSearch';
import CommunityBubble from './generalComponents/CommunityBubble.jsx';
import Dashboard, { DashboardHome } from './generalComponents/Dashboard.jsx';
import NewsletterSubscribersDashboard from './generalComponents/NewsletterSubscribersDashboard.jsx';
import ConsultationsDashboard from './topics/ConsultationsDashboard.jsx';
import FeaturedBooksAdmin from './content/FeaturedBooksAdmin.jsx';
import FeaturedEventsDashboard from './events/FeaturedEventsDashboard.jsx';
import BchPaymentsDashboard from './payments/BchPaymentsDashboard.jsx';
import KnowledgePathSnapshotsDashboard from './knowledgePaths/KnowledgePathSnapshotsDashboard.jsx';
import EthereumCredentialsDashboard from './certificates/EthereumCredentialsDashboard.jsx';
import MessageThread from './messages/MessageThread.jsx';
import ThreadList from './messages/ThreadList.jsx';
import MessagesLayout from './messages/MessagesLayout';
import Notifications from './profiles/Notifications';
import EventsList from './events/EventsList.jsx';
import EventCreate from './events/EventCreate.jsx';
import EventDetail from './events/EventDetail.jsx';
import EventEdit from './events/EventEdit.jsx';
import UserEvents from './events/UserEvents.jsx';
import ManageEvent from './events/ManageEvent.jsx';

/** Redirects /content/:contentId to /content/:contentId/library so bare content URLs show the library view. */
const ContentIdRedirect = () => {
  const { contentId } = useParams();
  return <Navigate to={`/content/${contentId}/library`} replace />;
};

const BookClubForoQuestionRedirect = () => {
  const { slug, questionId } = useParams();
  return <Navigate to={`/club-de-lectura/${slug}/foro/${questionId}`} replace />;
};

const isTelegramInAppBrowser = () => {
  if (typeof window === 'undefined') {
    return false;
  }

  const ua = navigator.userAgent || '';
  return Boolean(
    window.TelegramWebview ||
    window.TelegramWebviewProxy ||
    window.TelegramWebviewProxyProto ||
    /Telegram/i.test(ua)
  );
};

const TelegramNotSupportedMessage = () => {
  const { t } = useTranslation();
  return (
  <main
    style={{
      minHeight: '70vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
    }}
  >
    <section
      style={{
        maxWidth: '640px',
        width: '100%',
        border: '1px solid #d9d9d9',
        borderRadius: '12px',
        padding: '24px',
        background: '#fff',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.08)',
      }}
    >
      <h1 style={{ marginTop: 0, marginBottom: '12px' }}>
        {t('errors.telegramTitle')}
      </h1>
      <p style={{ margin: 0, lineHeight: 1.5 }}>
        {t('errors.telegramBody')}
      </p>
    </section>
  </main>
  );
};

const AppContent = () => {
  const { theme } = useThemeMode();
  
  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <MetaPixelTracker />
        <GoogleAnalyticsTracker />
        <AuthProvider>
          <NotificationsProvider>
          <Routes>
          <Route path="mantenimiento" element={<Maintenance />} />
          <Route path="club-de-lectura" element={<ClubDeLectura />} />
          <Route path="club-de-lectura/:slug" element={<BookClubLayout />}>
            <Route index element={<BookClubOverview />} />
            <Route path="misiones" element={<BookClubMissions />} />
            <Route path="comunidad" element={<BookClubCommunity />} />
            <Route path="investigacion" element={<BookClubInvestigation />} />
            <Route path="presentate" element={<BookClubIntroduction />} />
            <Route path="foro" element={<DiscussionQuestionsList />} />
            <Route path="foro/:questionId" element={<DiscussionQuestionDetail />} />
            <Route path="preguntas" element={<Navigate to="foro" replace />} />
            <Route path="preguntas/:questionId" element={<BookClubForoQuestionRedirect />} />
            <Route path="reuniones" element={<BookClubMeetings />} />
          </Route>
          <Route path="cursos/:code/aula" element={<CourseAulaLayout />}>
            <Route index element={<CourseAulaOverview />} />
            <Route path="misiones" element={<CourseAulaMissions />} />
            <Route path="foro" element={<CourseAulaForum />} />
            <Route path="foro/:questionId" element={<CourseAulaForumQuestion />} />
            <Route path="comunidad" element={<CourseAulaCommunity />} />
            <Route path="investigacion" element={<CourseAulaInvestigation />} />
            <Route path="reuniones" element={<CourseAulaMeetings />} />
          </Route>
          <Route element={<MainLayout />}>
            <Route
              path="/"
              element={isTelegramInAppBrowser() ? <TelegramNotSupportedMessage /> : <Home />}
            />
            <Route path="como-funciona" element={<Navigate to="/como-funciona/archivo-y-preservacion" replace />} />
            <Route path="como-funciona/:slug" element={<HowItWorksGuide />} />
            <Route path="cursos/real-historia-bitcoin" element={<RealHistoriaBitcoinLanding />} />
            <Route path="cursos/real-historia-bitcoin/checkout" element={<RealHistoriaBitcoinCheckout />} />
            <Route path="courses/real-historia-bitcoin" element={<Navigate to="/cursos/real-historia-bitcoin" replace />} />
            <Route path="courses/real-historia-bitcoin/checkout" element={<Navigate to="/cursos/real-historia-bitcoin/checkout" replace />} />
            <Route path="payments/payphone/result" element={<PayphoneResultPage />} />
            <Route path="unirme" element={<NewsletterSubscribe />} />
            <Route path="profiles">
              <Route path="login" element={
                <GoogleOAuthInitializer>
                  <Login />
                </GoogleOAuthInitializer>
              } />
              <Route path="register" element={
                <GoogleOAuthInitializer>
                  <Register />
                </GoogleOAuthInitializer>
              } />
              <Route path="forgot-password" element={<ForgotPassword />} />
              <Route
                path="password-reset/confirm/:uid/:token"
                element={<PasswordResetConfirm />}
              />
              <Route path="completar-cuenta" element={<CompletarCuenta />} />
              <Route path="login_successful" element={<LoginSuccessful />} />
              <Route path="logout" element={<Logout />} />
              <Route path="notifications" element={<Notifications />} />
            </Route>
            <Route path="content">
              <Route path="library_user" element={<LibraryUser />} />
              <Route path="collections" element={<CollectionsUser />} />
              <Route path="collections/shared" element={<SharedCollections />} />
              <Route path="collections/create" element={<CreateCollectionForm />} />
              <Route path="collections/:collectionId" element={<Collection />} />
              <Route path="collections/:collectionId/edit" element={<ProtectedRoute><CollectionEditContent /></ProtectedRoute>} />
              <Route path="create_topic" element={<ProtectedRoute><TopicCreationForm /></ProtectedRoute>} />
              <Route path="topics/:topicId/edit" element={<ProtectedRoute><TopicEdit /></ProtectedRoute>} />
              <Route path="topics" element={<TopicList />} />
              <Route path="topics/:topicId/timeline/suggest" element={<ProtectedRoute><TopicTimelineEntrySuggestionPage /></ProtectedRoute>} />
              <Route path="topics/:topicId/timeline/:entryId/suggest-content" element={<ProtectedRoute><TopicTimelineEntryContentSuggestionPage /></ProtectedRoute>} />
              <Route path="topics/:topicId/timeline/new" element={<ProtectedRoute><TopicTimelineEntryPage /></ProtectedRoute>} />
              <Route path="topics/:topicId/timeline/:entryId/edit" element={<ProtectedRoute><TopicTimelineEntryPage /></ProtectedRoute>} />
              <Route path="topics/:topicId/add-content" element={<ProtectedRoute><TopicAddContent /></ProtectedRoute>} />
              <Route path="topics/:topicId/edit-content" element={<ProtectedRoute><TopicEditContent /></ProtectedRoute>} />
              <Route path="topics/:topicId" element={<TopicDetail />} />
              <Route path="topics/:topicId/suggestions" element={<ProtectedRoute><TopicContentSuggestionsPage /></ProtectedRoute>} />
              <Route path="topics/:topicId/:mediaType" element={<TopicContentMediaType />} />
              <Route path=":contentId" element={<ContentIdRedirect />} />
              <Route path=":contentId/topic/:topicId" element={<ContentDetailsTopic />} />
              <Route path=":contentId/library" element={<ContentDetailsLibrary />} />
              <Route path=":contentId/transcript" element={<ContentTranscriptPage />} />
              <Route path="search/:contentId" element={<ContentDetailsSearch />} />
              <Route path=":contentId/edit" element={<ProtectedRoute><ContentProfileEdit /></ProtectedRoute>} />
              <Route path="library_upload_content" element={<LibraryUploadContent />} />
              <Route path="library_upload_folder" element={<LibraryFolderUpload />} />
            </Route>
            <Route path="knowledge_path">
              <Route path="" element={<KnowledgePathList />} />
              <Route path="funding" element={<FundingList />} />
              <Route path="funding/new" element={<ProtectedRoute><FundingCreate /></ProtectedRoute>} />
              <Route path="funding/how" element={<FundingGuide />} />
              <Route path="funding/:proposalId" element={<FundingDetail />} />
              <Route path="funding/:proposalId/edit" element={<ProtectedRoute><FundingEdit /></ProtectedRoute>} />
              <Route path=":pathId" element={<ProtectedRoute><KnowledgePathDetail /></ProtectedRoute>} />
              <Route path="create" element={<ProtectedRoute><KnowledgePathCreationForm /></ProtectedRoute>} />
              <Route path=":pathId/edit" element={<ProtectedRoute><KnowledgePathEdit /></ProtectedRoute>} />
              <Route path=":pathId/add-node" element={<ProtectedRoute><NodeCreate /></ProtectedRoute>} />
              <Route path=":pathId/nodes/:nodeId/edit" element={<ProtectedRoute><NodeEdit /></ProtectedRoute>} />
              <Route path=":pathId/nodes/:nodeId" element={<ProtectedRoute><NodeDetail /></ProtectedRoute>} />
            </Route>

            <Route path="quizzes">
              <Route path=":pathId/create" element={<ProtectedRoute><QuizForm mode="create" /></ProtectedRoute>} />
              <Route path=":quizId/edit" element={<ProtectedRoute><QuizForm mode="edit" /></ProtectedRoute>} />
              <Route path=":quizId" element={<Quiz />} />
            </Route>
            <Route path="publications">
              <Route path="create" element={<ProtectedRoute><PublicationCreationForm /></ProtectedRoute>} />
              <Route path=":publicationId/edit" element={<ProtectedRoute><PublicationEditForm /></ProtectedRoute>} />
              <Route path=":publicationId" element={<PublicationDetail />} />
            </Route>
            <Route path="search" element={<MainSearch />} />
            <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>}>
              <Route index element={<DashboardHome />} />
              <Route path="suscriptores" element={<NewsletterSubscribersDashboard />} />
              <Route path="consultas" element={<ConsultationsDashboard />} />
              <Route path="libros-destacados" element={<FeaturedBooksAdmin />} />
              <Route path="evento-destacado" element={<FeaturedEventsDashboard />} />
              <Route path="pagos-bch" element={<BchPaymentsDashboard />} />
              <Route path="snapshots" element={<KnowledgePathSnapshotsDashboard />} />
              <Route path="certificados" element={<EthereumCredentialsDashboard />} />
              <Route path="credenciales" element={<Navigate to="/dashboard/certificados" replace />} />
              <Route path="programas" element={<ProgramsDashboard />} />
              <Route path="cursos/nuevo" element={<CourseAdminGeneral mode="create" />} />
              <Route path="cursos/:code" element={<CourseAdminLayout />}>
                <Route index element={<Navigate to="general" replace />} />
                <Route path="general" element={<CourseAdminGeneral />} />
                <Route path="conexiones" element={<CourseAdminConnections />} />
                <Route path="reuniones" element={<CourseAdminMeetings />} />
                <Route path="foro" element={<CourseAdminQuestions />} />
              </Route>
              <Route path="book-clubs/nuevo" element={<BookClubAdminGeneral mode="create" />} />
              <Route path="book-clubs/:slug" element={<BookClubAdminLayout />}>
                <Route index element={<Navigate to="general" replace />} />
                <Route path="general" element={<BookClubAdminGeneral />} />
                <Route path="conexiones" element={<BookClubAdminConnections />} />
                <Route path="misiones" element={<BookClubAdminMissions />} />
                <Route path="reuniones" element={<BookClubAdminMeetings />} />
                <Route path="preguntas" element={<BookClubAdminQuestions />} />
                <Route path="miembros" element={<BookClubAdminMembers />} />
              </Route>
            </Route>
            <Route path="welcome" element={<Welcome />} />
            <Route path="acbc-tokens" element={<ProtectedRoute><TokenBuyPage /></ProtectedRoute>} />
            <Route path="messages" element={<MessagesLayout />}>
              <Route path="thread/:userId" element={<MessageThread />} />
            </Route>
            <Route path="events">
              <Route path="" element={<EventsList />} />
              <Route path="create" element={<ProtectedRoute><EventCreate /></ProtectedRoute>} />
              <Route path=":eventId" element={<EventDetail />} />
              <Route path=":eventId/edit" element={<ProtectedRoute><EventEdit /></ProtectedRoute>} />
              <Route path=":eventId/manage" element={<ProtectedRoute><ManageEvent /></ProtectedRoute>} />
            </Route>
          </Route>

          {/* Unified Profile pages with full-width layout */}
          <Route element={<ProfilePageLayout />}>
            <Route path="profiles/my_profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="profiles/my_profile/edit" element={<ProtectedRoute><EditProfile /></ProtectedRoute>} />
            <Route path="profiles/user_profile/:profileId" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="profiles/profile_certificates" element={<ProtectedRoute><Certificates /></ProtectedRoute>} />
            <Route path="profiles/certificate-requests" element={<ProtectedRoute><CertificateRequests /></ProtectedRoute>} />
            <Route path="profiles/my_events" element={<ProtectedRoute><UserEvents /></ProtectedRoute>} />
            <Route path="profiles/profile_bookmarks" element={<ProtectedRoute><Bookmarks /></ProtectedRoute>} />
          </Route>
          <Route path="*" element={<NotFound />} />
          </Routes>
          </NotificationsProvider>
        </AuthProvider>
        <CommunityBubble />
      </Router>
    </MuiThemeProvider>
  );
};

const App = () => {
  return (
    <I18nextProvider i18n={i18n}>
      <DocumentLanguage />
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </I18nextProvider>
  );
};

export default App;
