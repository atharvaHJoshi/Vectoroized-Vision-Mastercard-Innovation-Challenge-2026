/**
 * SovereignGuard — Design System Exports
 * Single entry point for all UI components
 */
export {
  // Buttons
  Button,
  IconButton,

  // Forms
  TextField,
  Select,
  Checkbox,
  Radio,
  Toggle,

  // Data display
  MetricCard,
  Kpi,
  Surface,
  Card,
  HeroSurface,
  DataTable,
  Table,
  Badge,
  Tag,
  Avatar,
  AvatarGroup,
  Divider,

  // Feedback
  Skeleton,
  SkeletonGroup,
  ErrorNote,
  EmptyState,
  LoadingOverlay,

  // Overlays
  Modal,
  Drawer,
  ToastProvider,
  useToast,
  Tooltip,

  // Navigation
  CommandPalette,
  ContextMenu,
  Dropdown,
  Tabs,
  TabPanels,

  // Animation
  StaggeredEntrance,
  PageTransition,

  // Responsive
  Hidden,
} from "./DesignSystem";

// Legacy components (used by existing views)
export {
  RunBanner,
  ProgressLog,
  useHealth,
} from "./LegacyUI";

// Chart components (unchanged)
export {
  BarChart,
  StackedBar,
  LineChart,
  Gauge,
  Waterfall,
  DeltaBar,
  StagePipeline,
  EntropyBar,
} from "./Charts";

// API utilities (unchanged)
export {
  get,
  post,
  runJob,
  pct,
  num,
  int,
  money,
  signed,
  severityClass,
  bandClass,
  recallColour,
  ATTACK_LABEL,
  shortAttack,
} from "../lib/api";