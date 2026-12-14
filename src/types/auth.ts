import type { Session, User } from '@supabase/supabase-js';
import type { Database } from './database.types';

export type RoleCode = 'organization_owner' | 'bakery_manager' | 'branch_manager' | 'cashier';

export type PermissionCode =
  | 'org:manage'
  | 'user:manage'
  | 'pricing:manage'
  | 'dashboard:consolidated'
  | 'dashboard:branch'
  | 'supplier:manage'
  | 'purchase:create'
  | 'purchase:approve'
  | 'inventory:read'
  | 'inventory:adjust'
  | 'transfer:manage'
  | 'transfer:receive'
  | 'production:manage'
  | 'pos:sell'
  | 'shift:approve'
  | 'expense:manage'
  | 'sync:resolve'
  | 'report:consolidated'
  | 'report:branch'
  | 'audit:read'
  | 'device:provision';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type RoleRow = Database['public']['Tables']['roles']['Row'];
export type PermissionRow = Database['public']['Tables']['permissions']['Row'];
export type OrganizationRow = Database['public']['Tables']['organizations']['Row'];
export type BakeryRow = Database['public']['Tables']['bakeries']['Row'];
export type BranchRow = Database['public']['Tables']['branches']['Row'];
export type BranchSettingsRow = Database['public']['Tables']['branch_settings']['Row'];
export type ProductRow = Database['public']['Tables']['products']['Row'];
export type ProductPriceRow = Database['public']['Tables']['product_prices']['Row'];
export type DeviceRow = Database['public']['Tables']['devices']['Row'];

export interface UserAccessContext {
  userId: string;
  profile: ProfileRow;
  organizations: OrganizationRow[];
  activeOrganization: OrganizationRow | null;
  primaryRoleCode: RoleCode | null;
  roleLabelAr: string;
  delegatedBakeryIds: string[];
  assignedBranchIds: string[];
  accessibleBakeries: BakeryRow[];
  accessibleBranches: BranchRow[];
  permissions: PermissionCode[];
  fetchedAt: string;
}

export interface OfflineAuthEnvelope {
  user_id: string;
  email: string | null;
  full_name: string;
  organization_id: string;
  organization_name: string;
  branch_id: string;
  branch_name: string;
  device_id: string;
  device_code: string;
  role_code: RoleCode;
  permissions: PermissionCode[];
  pin_hash_hex: string;
  pin_salt_hex: string;
  provisioned_at: string;
  offline_expires_at: string;
}

export interface AuthState {
  status: 'loading' | 'unauthenticated' | 'authenticated' | 'offline_unlocked';
  session: Session | null;
  user: User | null;
  access: UserAccessContext | null;
  offlineEnvelope: OfflineAuthEnvelope | null;
  error: string | null;
}
