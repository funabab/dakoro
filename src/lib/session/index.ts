export { createBuddyReplies } from "./buddy";
export {
  type CreateSessionDepsOptions,
  createSessionDeps,
  type SessionEnvironment,
  type SessionPersistenceStore,
} from "./create-session-deps";
export {
  createFakeJudge,
  createFakeNano,
  createFakeNotifications,
  createFakePersistence,
  createFakePipManager,
  createFakeScreenCapture,
  createFakeSessionEnvironment,
  createFakeSessionVoice,
  createFakeSpeechSession,
  createFakeTrustedClock,
  type FakeJudge,
  type FakeNano,
  type FakeNanoOptions,
  type FakeNotifications,
  type FakePersistence,
  type FakePipManager,
  type FakePipManagerOptions,
  type FakeScreenCapture,
  type FakeSessionEnvironment,
  type FakeSessionOptions,
  type FakeSessionVoice,
  type FakeSpeechSession,
  type FakeSpeechSessionOptions,
  type FakeTrustedClock,
  type FakeTrustedClockOptions,
} from "./fakes";
export {
  createFirestoreSessionStore,
  sessionFinishData,
  sessionStartData,
} from "./firestore-sessions";
export { createFrameReader, type FrameReader, type FrameReading } from "./frame-reader";
export { createFirebaseJudgeModel, createJudge, type JudgeAdapter } from "./judge";
export {
  cleanKeyNames,
  createKeyNamesAdapter,
  KEY_NAMES_DEBOUNCE_MS,
  type KeyNamesAdapter,
} from "./key-names";
export {
  createFirebaseNanoBackend,
  createNanoClient,
  modelLostReason,
  NANO_READY,
  type NanoBackend,
  type NanoClient,
  type NanoGenerateRequest,
  type NanoImage,
  type NanoSchemaName,
  NanoUnavailableError,
} from "./nano";
export {
  createSessionNotifications,
  type NotificationConstructorLike,
  type NotificationPermissionState,
  notificationCopy,
  notificationTag,
  type SessionNotifications,
} from "./notifications";
export {
  createSessionPersistence,
  isRecordStale,
  isSlotFree,
  SessionOutcomeConflictError,
  type SessionPersistence,
  type SessionRecordStore,
  SessionSlotLostError,
  SessionSlotTakenError,
  type SessionStartOptions,
  type SlotSnapshot,
} from "./persistence";
export {
  createPipManager,
  type DocumentPictureInPictureLike,
  type PipContent,
  type PipDocumentLike,
  type PipManager,
  type PipWindowLike,
  type PipWindowRequestOptions,
} from "./pip";
export {
  type CapturedFrame,
  type CapturedImage,
  createScreenCapture,
  createVideoFrameSource,
  type FrameSource,
  type ScreenCapture,
  type ShareStartResult,
  WHOLE_SCREEN_CONSTRAINTS,
} from "./screen";
export { createScreenWatcher, type ScreenWatcher } from "./screen-watcher";
export {
  createSpeechSession,
  type SessionSpeechOptions,
  type SpeechRecognitionLike,
  type SpeechSession,
  type SpeechSessionError,
  type SpeechSessionHandlers,
} from "./speech";
export {
  createTrustedClock,
  type TrustedClock,
  type TrustedClockOptions,
  type TrustedTimeFetch,
  type TrustedTimeResponse,
} from "./trusted-time";
export {
  createSessionVoice,
  type SessionVoice,
  type SessionVoiceOptions,
  type VoiceAudioContextLike,
  type VoiceModelLike,
} from "./voice";
