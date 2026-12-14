import type { Database } from './database.types';
import type { RoleCode } from './auth';

export type OrganizationRow = Database['public']['Tables']['organizations']['Row'];
export type OrganizationSettingsRow = Database['public']['Tables']['organization_settings']['Row'];
export type BakeryRow = Database['public']['Tables']['bakeries']['Row'];
export type BranchRow = Database['public']['Tables']['branches']['Row'];
export type BranchSettingsRow = Database['public']['Tables']['branch_settings']['Row'];
export type ProductRow = Database['public']['Tables']['products']['Row'];
export type ProductPriceRow = Database['public']['Tables']['product_prices']['Row'];
export type DeviceRow = Database['public']['Tables']['devices']['Row'];
export type OrgMembershipRow = Database['public']['Tables']['organization_memberships']['Row'];
export type BakeryMembershipRow = Database['public']['Tables']['bakery_memberships']['Row'];
export type BranchMembershipRow = Database['public']['Tables']['branch_memberships']['Row'];
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type RoleRow = Database['public']['Tables']['roles']['Row'];

export interface OrgMemberSummary {
  profile: ProfileRow;
  orgMembership: OrgMembershipRow;
  role: RoleRow;
  bakeryMemberships: BakeryMembershipRow[];
  branchMemberships: BranchMembershipRow[];
}

export interface CreateStaffUserRequest {
  organization_id: string;
  full_name: string;
  email: string;
  password: string;
  phone?: string;
  role_code: Exclude<RoleCode, 'organization_owner'>;
  bakery_ids?: string[];
  branch_ids?: string[];
}

export interface ProvisionedBootstrapCache {
  organization: OrganizationRow;
  organization_settings: OrganizationSettingsRow | null;
  branch: BranchRow;
  branch_settings: BranchSettingsRow | null;
  device: DeviceRow;
  products: ProductRow[];
  active_prices: ProductPriceRow[];
  cached_at: string;
}
