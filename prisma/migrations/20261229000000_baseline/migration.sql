-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OrganizationRole" AS ENUM ('OWNER', 'ADMIN', 'MANAGER', 'SELLER');

-- CreateEnum
CREATE TYPE "EventRole" AS ENUM ('MANAGER', 'SELLER', 'VALIDATOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('CASH', 'DIGITAL', 'TRANSFER');

-- CreateEnum
CREATE TYPE "GlobalStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CONCLUDED', 'DELETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "TicketTypes" AS ENUM ('NORMAL', 'ABONO', 'PROMO', 'DESCUENTO', 'COMPRA_X_OBTEN_Y');

-- CreateEnum
CREATE TYPE "TicketTypeStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ENDED', 'DELETED', 'SOLDOUT');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('ACTIVE', 'PAID', 'PENDING', 'EXPIRED', 'AWAITING_TRANSFER');

-- CreateEnum
CREATE TYPE "TicketOrderStatus" AS ENUM ('VALIDATED', 'NOT_VALIDATED', 'CANCELED');

-- CreateEnum
CREATE TYPE "PromotionType" AS ENUM ('DESCUENTO', 'COMPRA_X_OBTEN_Y');

-- CreateEnum
CREATE TYPE "PromotionStatus" AS ENUM ('ACTIVA', 'INACTIVA');

-- CreateEnum
CREATE TYPE "TicketPackageStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELED');

-- CreateEnum
CREATE TYPE "TicketPackagePaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('INCREASE', 'DECREASE');

-- CreateEnum
CREATE TYPE "ValidationAction" AS ENUM ('VALIDATE', 'INVALIDATE');

-- CreateEnum
CREATE TYPE "EventCategory" AS ENUM ('MUSIC', 'THEATER', 'CONFERENCE', 'SPORT', 'ART', 'GASTRONOMY', 'COMEDY', 'DANCE', 'FESTIVAL', 'CINEMA', 'CORPORATE', 'EXHIBITION', 'NIGHTLIFE', 'WORKSHOP', 'OTHER');

-- CreateEnum
CREATE TYPE "VenueType" AS ENUM ('BAR', 'TEATRO', 'SALON_DE_EVENTOS', 'ANFITEATRO', 'BOLICHE', 'CENTRO_DE_CONVENCIONES', 'ESTADIO', 'CLUB_SOCIAL', 'ESPACIO_CULTURAL', 'OTRO');

-- CreateEnum
CREATE TYPE "ProducerSource" AS ENUM ('WEBSITE', 'SUPERADMIN');

-- CreateEnum
CREATE TYPE "ProducerStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'IN_DEBT', 'DELETED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "FeaturedEventStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "VenueStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "VenueElementType" AS ENUM ('ROW', 'STAGE', 'TABLE', 'TEXT', 'ENTRANCE', 'EXIT');

-- CreateEnum
CREATE TYPE "SeatPattern" AS ENUM ('ALL', 'ODD', 'EVEN');

-- CreateEnum
CREATE TYPE "SeatOrder" AS ENUM ('ASC', 'DESC');

-- CreateEnum
CREATE TYPE "SeatStatus" AS ENUM ('AVAILABLE', 'HELD', 'SOLD', 'BLOCKED');

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_configurations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventSoldOutNotification" BOOLEAN NOT NULL DEFAULT false,
    "ticketTypeSoldOutNotification" BOOLEAN NOT NULL DEFAULT false,
    "eventToBeSoldOutNotification" BOOLEAN NOT NULL DEFAULT false,
    "ticketTypePublishedNotification" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "user_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "state" TEXT,
    "city" TEXT,
    "logo" TEXT,
    "logoPublicId" TEXT,
    "website" TEXT,
    "venueType" "VenueType",
    "eventCategories" "EventCategory"[],
    "createdFrom" "ProducerSource" NOT NULL DEFAULT 'WEBSITE',
    "status" "ProducerStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producer_members" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "role" "OrganizationRole" NOT NULL DEFAULT 'SELLER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producer_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producer_configurations" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "serviceCharge" INTEGER DEFAULT 0,
    "maxValidatorsPerEvent" INTEGER DEFAULT 1,
    "maxInvitesPerEvent" INTEGER DEFAULT 0,
    "maxTicketsPerEvent" INTEGER DEFAULT 0,

    CONSTRAINT "producer_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_packages" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "totalPrice" DECIMAL(10,2) NOT NULL,
    "status" "TicketPackageStatus" NOT NULL DEFAULT 'ACTIVE',
    "paymentStatus" "TicketPackagePaymentStatus" NOT NULL DEFAULT 'PENDING',
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "notes" TEXT,
    "mpPaymentId" TEXT,
    "mpDateApproved" TIMESTAMP(3),
    "mpPaymentMethodId" TEXT,
    "mpPaymentTypeId" TEXT,
    "mpInstallments" INTEGER,
    "mpAuthorizationCode" TEXT,
    "mpTransactionAmount" DECIMAL(10,2),
    "mpNetReceivedAmount" DECIMAL(10,2),
    "mpFeeAmount" DECIMAL(10,2),
    "mpCurrencyId" TEXT,
    "mpRawResponse" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ticket_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_ticket_allocations" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_ticket_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "OrganizationRole" NOT NULL DEFAULT 'SELLER',
    "inviterId" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "state" TEXT,
    "city" TEXT,
    "image" TEXT,
    "imagePublicId" TEXT,
    "thumbnailImage" TEXT,
    "thumbnailImagePublicId" TEXT,
    "featuredImage" TEXT,
    "featuredImagePublicId" TEXT,
    "dates" TEXT,
    "startDate" TIMESTAMP(3),
    "saleEndDate" TIMESTAMP(3),
    "eventEndDate" TIMESTAMP(3),
    "status" "GlobalStatus" NOT NULL,
    "eventType" "EventType" NOT NULL DEFAULT 'PUBLIC',
    "category" "EventCategory",
    "legalText" TEXT,
    "restrictions" TEXT[],
    "venue" TEXT,
    "ageRestriction" INTEGER,
    "website" TEXT,
    "hasVenueMap" BOOLEAN NOT NULL DEFAULT false,
    "producerId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_members" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "role" "EventRole" NOT NULL DEFAULT 'SELLER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_types" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "date" TIMESTAMP(3),
    "time" TEXT,
    "price" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) DEFAULT 0,
    "limit_per_sale" INTEGER,
    "buyGet" INTEGER,
    "eventId" TEXT NOT NULL,
    "createdById" TEXT,
    "status" "TicketTypeStatus" NOT NULL,
    "type" "TicketTypes" NOT NULL,
    "startDate" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3),
    "quantity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "dates" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isFree" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ticket_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_stock_movements" (
    "id" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "performedById" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "delta" INTEGER NOT NULL,
    "previousQuantity" INTEGER NOT NULL,
    "newQuantity" INTEGER NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "lastName" TEXT,
    "dni" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "totalPrice" DECIMAL(10,2),
    "subtotal" DECIMAL(10,2),
    "discountAmount" DECIMAL(10,2),
    "serviceChargeAmount" DECIMAL(10,2),
    "hasPromo" BOOLEAN NOT NULL DEFAULT false,
    "hasCode" BOOLEAN NOT NULL DEFAULT false,
    "discountCode" TEXT DEFAULT '',
    "status" "OrderStatus" NOT NULL,
    "ticketTypeId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "isInvitation" BOOLEAN NOT NULL DEFAULT false,
    "seatId" TEXT,
    "customizationToken" TEXT,
    "customizedAt" TIMESTAMP(3),
    "paymentMethodId" TEXT,
    "mpPaymentId" TEXT,
    "mpDateApproved" TIMESTAMP(3),
    "mpPaymentMethodId" TEXT,
    "mpPaymentTypeId" TEXT,
    "mpInstallments" INTEGER,
    "mpAuthorizationCode" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_orders" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "lastName" TEXT,
    "dni" TEXT,
    "email" TEXT,
    "base64Qr" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "orderId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "status" "TicketOrderStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "code" SERIAL,
    "ticketTypeId" TEXT,
    "isInvitation" BOOLEAN NOT NULL DEFAULT false,
    "validatedAt" TIMESTAMP(3),
    "validatedBy" TEXT,

    CONSTRAINT "ticket_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canceled_ticket_orders" (
    "id" TEXT NOT NULL,
    "ticketOrderId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "refunded" BOOLEAN NOT NULL DEFAULT false,
    "canceledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceledById" TEXT NOT NULL,

    CONSTRAINT "canceled_ticket_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "validator_tokens" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "eventId" TEXT NOT NULL,

    CONSTRAINT "validator_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "validator_sessions" (
    "id" TEXT NOT NULL,
    "validatorTokenId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "userAgent" TEXT,
    "platform" TEXT,
    "screenResolution" TEXT,
    "timezone" TEXT,
    "language" TEXT,
    "ipAddress" TEXT,

    CONSTRAINT "validator_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "validation_events" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "ticketOrderId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "action" "ValidationAction" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "validation_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discount_codes" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "ticketTypeId" TEXT,
    "code" TEXT NOT NULL,
    "discount" INTEGER DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "status" "GlobalStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "discount_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "PromotionType" NOT NULL,
    "discount" DECIMAL(10,2),
    "limit" INTEGER,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "eventId" TEXT,
    "ticketTypeId" TEXT,
    "status" "PromotionStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" TEXT NOT NULL,
    "type" "PaymentType" NOT NULL,
    "name" TEXT,
    "producerId" TEXT NOT NULL,
    "userId" TEXT,
    "creatorId" TEXT NOT NULL,
    "apiKey" TEXT,
    "cbu" TEXT,
    "alias" TEXT,
    "transferEmail" TEXT,
    "instructions" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "commissionPercentage" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_payments" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "paymentMethodId" TEXT NOT NULL,

    CONSTRAINT "event_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "featured_events" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "FeaturedEventStatus" NOT NULL DEFAULT 'ACTIVE',
    "price" DECIMAL(10,2) NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "featured_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venues" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "description" TEXT,
    "widthCells" INTEGER NOT NULL DEFAULT 40,
    "heightCells" INTEGER NOT NULL DEFAULT 30,
    "status" "VenueStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_sectors" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#3b82f6',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "venue_sectors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venue_elements" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "type" "VenueElementType" NOT NULL,
    "label" TEXT,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "color" TEXT,
    "rotation" DOUBLE PRECISION DEFAULT 0,
    "sectorId" TEXT,
    "rowLabel" TEXT,
    "startNumber" INTEGER DEFAULT 1,
    "seatCount" INTEGER,
    "seatPattern" "SeatPattern" DEFAULT 'ALL',
    "orderDirection" "SeatOrder" DEFAULT 'ASC',
    "seatSpacing" INTEGER DEFAULT 28,
    "tableCapacity" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "venue_elements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_venues" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_sector_mappings" (
    "id" TEXT NOT NULL,
    "eventVenueId" TEXT NOT NULL,
    "venueSectorId" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,

    CONSTRAINT "event_sector_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seats" (
    "id" TEXT NOT NULL,
    "eventVenueId" TEXT NOT NULL,
    "venueSectorId" TEXT NOT NULL,
    "rowElementId" TEXT NOT NULL,
    "rowLabel" TEXT NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "seatCode" TEXT NOT NULL,
    "tableCapacity" INTEGER,
    "status" "SeatStatus" NOT NULL DEFAULT 'AVAILABLE',
    "heldUntil" TIMESTAMP(3),
    "ticketOrderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_email_token_key" ON "VerificationToken"("email", "token");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_token_key" ON "PasswordResetToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_email_token_key" ON "PasswordResetToken"("email", "token");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_configurations_userId_key" ON "user_configurations"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "producers_slug_key" ON "producers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "producers_email_key" ON "producers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "producer_members_userId_key" ON "producer_members"("userId");

-- CreateIndex
CREATE INDEX "producer_members_producerId_idx" ON "producer_members"("producerId");

-- CreateIndex
CREATE UNIQUE INDEX "producer_configurations_producerId_key" ON "producer_configurations"("producerId");

-- CreateIndex
CREATE INDEX "ticket_packages_producerId_idx" ON "ticket_packages"("producerId");

-- CreateIndex
CREATE UNIQUE INDEX "member_ticket_allocations_userId_key" ON "member_ticket_allocations"("userId");

-- CreateIndex
CREATE INDEX "member_ticket_allocations_producerId_idx" ON "member_ticket_allocations"("producerId");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_key" ON "invitations"("token");

-- CreateIndex
CREATE UNIQUE INDEX "events_slug_key" ON "events"("slug");

-- CreateIndex
CREATE INDEX "events_producerId_idx" ON "events"("producerId");

-- CreateIndex
CREATE INDEX "event_members_eventId_idx" ON "event_members"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "event_members_userId_eventId_key" ON "event_members"("userId", "eventId");

-- CreateIndex
CREATE INDEX "ticket_stock_movements_ticketTypeId_idx" ON "ticket_stock_movements"("ticketTypeId");

-- CreateIndex
CREATE INDEX "ticket_stock_movements_eventId_idx" ON "ticket_stock_movements"("eventId");

-- CreateIndex
CREATE INDEX "ticket_stock_movements_producerId_idx" ON "ticket_stock_movements"("producerId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_customizationToken_key" ON "orders"("customizationToken");

-- CreateIndex
CREATE INDEX "ticket_orders_eventId_status_idx" ON "ticket_orders"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "canceled_ticket_orders_ticketOrderId_key" ON "canceled_ticket_orders"("ticketOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "validator_tokens_token_key" ON "validator_tokens"("token");

-- CreateIndex
CREATE INDEX "validator_sessions_validatorTokenId_idx" ON "validator_sessions"("validatorTokenId");

-- CreateIndex
CREATE INDEX "validator_sessions_eventId_idx" ON "validator_sessions"("eventId");

-- CreateIndex
CREATE INDEX "validator_sessions_token_idx" ON "validator_sessions"("token");

-- CreateIndex
CREATE INDEX "validator_sessions_expiresAt_isActive_idx" ON "validator_sessions"("expiresAt", "isActive");

-- CreateIndex
CREATE INDEX "validation_events_sessionId_idx" ON "validation_events"("sessionId");

-- CreateIndex
CREATE INDEX "validation_events_ticketOrderId_idx" ON "validation_events"("ticketOrderId");

-- CreateIndex
CREATE INDEX "validation_events_eventId_idx" ON "validation_events"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "event_payments_eventId_paymentMethodId_key" ON "event_payments"("eventId", "paymentMethodId");

-- CreateIndex
CREATE INDEX "featured_events_eventId_idx" ON "featured_events"("eventId");

-- CreateIndex
CREATE INDEX "featured_events_startDate_endDate_idx" ON "featured_events"("startDate", "endDate");

-- CreateIndex
CREATE INDEX "venues_producerId_idx" ON "venues"("producerId");

-- CreateIndex
CREATE INDEX "venue_sectors_venueId_idx" ON "venue_sectors"("venueId");

-- CreateIndex
CREATE INDEX "venue_elements_venueId_idx" ON "venue_elements"("venueId");

-- CreateIndex
CREATE INDEX "venue_elements_sectorId_idx" ON "venue_elements"("sectorId");

-- CreateIndex
CREATE UNIQUE INDEX "event_venues_eventId_key" ON "event_venues"("eventId");

-- CreateIndex
CREATE INDEX "event_venues_venueId_idx" ON "event_venues"("venueId");

-- CreateIndex
CREATE INDEX "event_sector_mappings_eventVenueId_idx" ON "event_sector_mappings"("eventVenueId");

-- CreateIndex
CREATE UNIQUE INDEX "event_sector_mappings_eventVenueId_venueSectorId_key" ON "event_sector_mappings"("eventVenueId", "venueSectorId");

-- CreateIndex
CREATE UNIQUE INDEX "event_sector_mappings_eventVenueId_ticketTypeId_key" ON "event_sector_mappings"("eventVenueId", "ticketTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "seats_ticketOrderId_key" ON "seats"("ticketOrderId");

-- CreateIndex
CREATE INDEX "seats_eventVenueId_status_idx" ON "seats"("eventVenueId", "status");

-- CreateIndex
CREATE INDEX "seats_eventVenueId_venueSectorId_idx" ON "seats"("eventVenueId", "venueSectorId");

-- CreateIndex
CREATE UNIQUE INDEX "seats_eventVenueId_rowElementId_seatNumber_key" ON "seats"("eventVenueId", "rowElementId", "seatNumber");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_configurations" ADD CONSTRAINT "user_configurations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producer_members" ADD CONSTRAINT "producer_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producer_members" ADD CONSTRAINT "producer_members_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producer_configurations" ADD CONSTRAINT "producer_configurations_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_packages" ADD CONSTRAINT "ticket_packages_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_ticket_allocations" ADD CONSTRAINT "member_ticket_allocations_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_ticket_allocations" ADD CONSTRAINT "member_ticket_allocations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_members" ADD CONSTRAINT "event_members_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_stock_movements" ADD CONSTRAINT "ticket_stock_movements_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_stock_movements" ADD CONSTRAINT "ticket_stock_movements_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_stock_movements" ADD CONSTRAINT "ticket_stock_movements_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "payment_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_validatedBy_fkey" FOREIGN KEY ("validatedBy") REFERENCES "validator_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canceled_ticket_orders" ADD CONSTRAINT "canceled_ticket_orders_ticketOrderId_fkey" FOREIGN KEY ("ticketOrderId") REFERENCES "ticket_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canceled_ticket_orders" ADD CONSTRAINT "canceled_ticket_orders_canceledById_fkey" FOREIGN KEY ("canceledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validator_tokens" ADD CONSTRAINT "validator_tokens_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validator_sessions" ADD CONSTRAINT "validator_sessions_validatorTokenId_fkey" FOREIGN KEY ("validatorTokenId") REFERENCES "validator_tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validator_sessions" ADD CONSTRAINT "validator_sessions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validation_events" ADD CONSTRAINT "validation_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "validator_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validation_events" ADD CONSTRAINT "validation_events_ticketOrderId_fkey" FOREIGN KEY ("ticketOrderId") REFERENCES "ticket_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validation_events" ADD CONSTRAINT "validation_events_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_payments" ADD CONSTRAINT "event_payments_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_payments" ADD CONSTRAINT "event_payments_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "payment_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "featured_events" ADD CONSTRAINT "featured_events_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "featured_events" ADD CONSTRAINT "featured_events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "producers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_sectors" ADD CONSTRAINT "venue_sectors_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_elements" ADD CONSTRAINT "venue_elements_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venue_elements" ADD CONSTRAINT "venue_elements_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "venue_sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_venues" ADD CONSTRAINT "event_venues_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_venues" ADD CONSTRAINT "event_venues_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_sector_mappings" ADD CONSTRAINT "event_sector_mappings_eventVenueId_fkey" FOREIGN KEY ("eventVenueId") REFERENCES "event_venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_sector_mappings" ADD CONSTRAINT "event_sector_mappings_venueSectorId_fkey" FOREIGN KEY ("venueSectorId") REFERENCES "venue_sectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_sector_mappings" ADD CONSTRAINT "event_sector_mappings_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "ticket_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_eventVenueId_fkey" FOREIGN KEY ("eventVenueId") REFERENCES "event_venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_venueSectorId_fkey" FOREIGN KEY ("venueSectorId") REFERENCES "venue_sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_rowElementId_fkey" FOREIGN KEY ("rowElementId") REFERENCES "venue_elements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_ticketOrderId_fkey" FOREIGN KEY ("ticketOrderId") REFERENCES "ticket_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Baseline fix: Prisma genera `Int? @default(autoincrement())` como SERIAL,
-- que en Postgres implica NOT NULL. Las bases reales (creadas con `db push`)
-- tienen la columna nullable, como dice el schema. Sin esto, reaplicar las
-- migraciones desde cero (shadow DB de `migrate dev`) no reproduce la base real.
ALTER TABLE "ticket_orders" ALTER COLUMN "code" DROP NOT NULL;
