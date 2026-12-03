from django.urls import path

from payments import views
from payments.views_course_admin import (
    StaffCourseDetailView,
    StaffCourseEventListCreateView,
    StaffCourseEventUnlinkView,
    StaffCourseListCreateView,
)
from payments.views_course_aula import (
    CourseAulaMembersView,
    CourseAulaView,
    CourseDiscussionQuestionDetailView,
    CourseDiscussionQuestionListCreateView,
)
from payments.views_transcript_generation import (
    TranscriptGenerationBchPaymentView,
    TranscriptGenerationBchVerifyView,
    TranscriptGenerationPaymentView,
    TranscriptGenerationPaymentsListView,
    TranscriptGenerationTokenPaymentView,
)

urlpatterns = [
    path('status/', views.PaymentGatewayStatusView.as_view(), name='payment-gateway-status'),
    path('ipn/', views.NOWPaymentsIPNView.as_view(), name='nowpayments-ipn'),
    path('payphone/', views.PayphonePaymentCreateView.as_view(), name='payphone-payment-create'),
    path('payphone/return/', views.PayphoneReturnView.as_view(), name='payphone-return'),
    path('payphone/<int:payment_id>/', views.PayphonePaymentDetailView.as_view(), name='payphone-payment-detail'),
    path('registration/<int:registration_id>/', views.EventRegistrationPaymentView.as_view(), name='registration-payment-create'),
    path('registration/<int:registration_id>/list/', views.RegistrationPaymentsListView.as_view(), name='registration-payments-list'),
    path(
        'registration/<int:registration_id>/bch/',
        views.EventRegistrationBchPaymentView.as_view(),
        name='registration-bch',
    ),
    path(
        'registration/<int:registration_id>/bch/verify/',
        views.EventRegistrationBchVerifyView.as_view(),
        name='registration-bch-verify',
    ),
    path('courses/', views.PublicCourseListView.as_view(), name='course-list'),
    path('courses/<slug:course_code>/aula/', CourseAulaView.as_view(), name='course-aula'),
    path(
        'courses/<slug:course_code>/aula/members/',
        CourseAulaMembersView.as_view(),
        name='course-aula-members',
    ),
    path(
        'courses/<slug:course_code>/discussion-questions/',
        CourseDiscussionQuestionListCreateView.as_view(),
        name='course-discussion-questions',
    ),
    path(
        'courses/<slug:course_code>/discussion-questions/<int:pk>/',
        CourseDiscussionQuestionDetailView.as_view(),
        name='course-discussion-question-detail',
    ),
    path('courses/<slug:course_code>/', views.CourseDetailView.as_view(), name='course-detail'),
    path('course-purchases/', views.CoursePurchaseView.as_view(), name='course-purchase-create'),
    path('course-purchase/<int:purchase_id>/', views.CoursePurchasePaymentView.as_view(), name='course-purchase-payment-create'),
    path('course-purchase/<int:purchase_id>/list/', views.CoursePurchasePaymentsListView.as_view(), name='course-purchase-payments-list'),
    path('course-purchase/<int:purchase_id>/bch/', views.CoursePurchaseBchPaymentView.as_view(), name='course-purchase-bch'),
    path(
        'course-purchase/<int:purchase_id>/bch/verify/',
        views.CoursePurchaseBchVerifyView.as_view(),
        name='course-purchase-bch-verify',
    ),
    path('path-purchase/<int:purchase_id>/', views.PathPurchasePaymentView.as_view(), name='path-purchase-payment-create'),
    path('path-purchase/<int:purchase_id>/list/', views.PathPurchasePaymentsListView.as_view(), name='path-purchase-payments-list'),
    path('anchor-request/<int:request_id>/', views.AnchorRequestPaymentView.as_view(), name='anchor-request-payment-create'),
    path('anchor-request/<int:request_id>/list/', views.AnchorRequestPaymentsListView.as_view(), name='anchor-request-payments-list'),
    path('anchor-request/<int:request_id>/bch/', views.AnchorRequestBchPaymentView.as_view(), name='anchor-request-bch'),
    path('anchor-request/<int:request_id>/bch/verify/', views.AnchorRequestBchVerifyView.as_view(), name='anchor-request-bch-verify'),
    path('anchor-request/<int:request_id>/tokens/', views.AnchorRequestTokenPaymentView.as_view(), name='anchor-request-tokens'),
    path(
        'transcript-generation/<int:request_id>/',
        TranscriptGenerationPaymentView.as_view(),
        name='transcript-generation-payment-create',
    ),
    path(
        'transcript-generation/<int:request_id>/list/',
        TranscriptGenerationPaymentsListView.as_view(),
        name='transcript-generation-payments-list',
    ),
    path(
        'transcript-generation/<int:request_id>/bch/',
        TranscriptGenerationBchPaymentView.as_view(),
        name='transcript-generation-bch',
    ),
    path(
        'transcript-generation/<int:request_id>/bch/verify/',
        TranscriptGenerationBchVerifyView.as_view(),
        name='transcript-generation-bch-verify',
    ),
    path(
        'transcript-generation/<int:request_id>/tokens/',
        TranscriptGenerationTokenPaymentView.as_view(),
        name='transcript-generation-tokens',
    ),
    path('path-purchase/<int:purchase_id>/bch/', views.PathPurchaseBchPaymentView.as_view(), name='path-purchase-bch'),
    path('path-purchase/<int:purchase_id>/bch/verify/', views.PathPurchaseBchVerifyView.as_view(), name='path-purchase-bch-verify'),
    path('topic-purchase/<int:purchase_id>/bch/', views.TopicPurchaseBchPaymentView.as_view(), name='topic-purchase-bch'),
    path('topic-purchase/<int:purchase_id>/bch/verify/', views.TopicPurchaseBchVerifyView.as_view(), name='topic-purchase-bch-verify'),
    path('admin/bch-catalog/', views.AdminBchCatalogView.as_view(), name='admin-bch-catalog'),
    path('admin/courses/', StaffCourseListCreateView.as_view(), name='staff-course-list'),
    path('admin/courses/<slug:course_code>/', StaffCourseDetailView.as_view(), name='staff-course-detail'),
    path(
        'admin/courses/<slug:course_code>/events/',
        StaffCourseEventListCreateView.as_view(),
        name='staff-course-events',
    ),
    path(
        'admin/courses/<slug:course_code>/events/<int:pk>/',
        StaffCourseEventUnlinkView.as_view(),
        name='staff-course-event-unlink',
    ),
    path('admin/bch-orders/', views.AdminBchOrdersView.as_view(), name='admin-bch-orders'),
    path(
        'admin/bch-orders/<int:pk>/confirm/',
        views.AdminBchOrderConfirmView.as_view(),
        name='admin-bch-order-confirm',
    ),
    path(
        'bch-orders/<int:pk>/report-txid/',
        views.BchOrderReportTxidView.as_view(),
        name='bch-order-report-txid',
    ),
    path('admin/knowledge-paths/<int:pk>/', views.AdminKnowledgePathBchView.as_view(), name='admin-knowledge-path-bch'),
    path('admin/topics/<int:pk>/', views.AdminTopicBchView.as_view(), name='admin-topic-bch'),
    path('token-packages/', views.TokenPackageListView.as_view(), name='token-packages'),
    path('token-purchases/', views.TokenPurchaseListCreateView.as_view(), name='token-purchases'),
    path(
        'token-purchase/<int:purchase_id>/cancel/',
        views.TokenPurchaseCancelView.as_view(),
        name='token-purchase-cancel',
    ),
    path(
        'token-purchase/<int:purchase_id>/',
        views.TokenPurchasePaymentView.as_view(),
        name='token-purchase-payment-create',
    ),
    path(
        'token-purchase/<int:purchase_id>/list/',
        views.TokenPurchasePaymentsListView.as_view(),
        name='token-purchase-payments-list',
    ),
    path(
        'token-purchase/<int:purchase_id>/bch/',
        views.TokenPurchaseBchPaymentView.as_view(),
        name='token-purchase-bch',
    ),
    path(
        'token-purchase/<int:purchase_id>/bch/verify/',
        views.TokenPurchaseBchVerifyView.as_view(),
        name='token-purchase-bch-verify',
    ),
    path('<int:payment_id>/', views.CryptoPaymentDetailView.as_view(), name='crypto-payment-detail'),
]
