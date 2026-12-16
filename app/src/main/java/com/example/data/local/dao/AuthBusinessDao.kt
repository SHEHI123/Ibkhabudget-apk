package com.example.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.PermissionEntity
import com.example.data.local.entity.RoleEntity
import com.example.data.local.entity.UserEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface AuthBusinessDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertUser(user: UserEntity)

    @Update
    suspend fun updateUser(user: UserEntity)

    @Query("SELECT * FROM users WHERE email = :email LIMIT 1")
    suspend fun getUserByEmail(email: String): UserEntity?

    @Query("SELECT * FROM users WHERE id = :userId LIMIT 1")
    suspend fun getUserById(userId: String): UserEntity?

    @Query("SELECT * FROM users WHERE id = :userId LIMIT 1")
    fun observeUserById(userId: String): Flow<UserEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBusiness(business: BusinessEntity)

    @Update
    suspend fun updateBusiness(business: BusinessEntity)

    @Query("SELECT * FROM businesses WHERE ownerUserId = :userId ORDER BY createdAt ASC")
    fun observeBusinessesForOwner(userId: String): Flow<List<BusinessEntity>>

    @Query("SELECT * FROM businesses WHERE ownerUserId = :userId ORDER BY createdAt ASC")
    suspend fun getBusinessesForOwner(userId: String): List<BusinessEntity>

    @Query("""
        SELECT DISTINCT b.* FROM businesses b
        WHERE b.ownerUserId = :userId
           OR b.id IN (
               SELECT m.businessId FROM business_members m
               WHERE m.isActive = 1 AND (m.userId = :userId OR (TRIM(:email) != '' AND LOWER(TRIM(m.staffEmail)) = LOWER(TRIM(:email))))
           )
        ORDER BY b.createdAt ASC
    """)
    fun observeAccessibleBusinesses(userId: String, email: String): Flow<List<BusinessEntity>>

    @Query("""
        SELECT DISTINCT b.* FROM businesses b
        WHERE b.ownerUserId = :userId
           OR b.id IN (
               SELECT m.businessId FROM business_members m
               WHERE m.isActive = 1 AND (m.userId = :userId OR (TRIM(:email) != '' AND LOWER(TRIM(m.staffEmail)) = LOWER(TRIM(:email))))
           )
        ORDER BY b.createdAt ASC
    """)
    suspend fun getAccessibleBusinesses(userId: String, email: String): List<BusinessEntity>

    @Query("SELECT * FROM businesses WHERE id = :businessId LIMIT 1")
    fun observeBusiness(businessId: String): Flow<BusinessEntity?>

    @Query("SELECT * FROM businesses WHERE id = :businessId LIMIT 1")
    suspend fun getBusiness(businessId: String): BusinessEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBranch(branch: BranchEntity)

    @Query("SELECT * FROM branches WHERE businessId = :businessId ORDER BY isDefault DESC, name ASC")
    fun observeBranches(businessId: String): Flow<List<BranchEntity>>

    @Query("SELECT * FROM branches WHERE businessId = :businessId LIMIT 1")
    suspend fun getDefaultBranch(businessId: String): BranchEntity?

    @Query("SELECT COUNT(*) FROM branches WHERE businessId = :businessId")
    suspend fun countBranches(businessId: String): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBusinessSettings(settings: BusinessSettingsEntity)

    @Query("SELECT * FROM business_settings WHERE businessId = :businessId LIMIT 1")
    fun observeBusinessSettings(businessId: String): Flow<BusinessSettingsEntity?>

    @Query("SELECT * FROM business_settings WHERE businessId = :businessId LIMIT 1")
    suspend fun getBusinessSettings(businessId: String): BusinessSettingsEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRoles(roles: List<RoleEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPermissions(permissions: List<PermissionEntity>)

    @Query("SELECT * FROM roles")
    fun observeRoles(): Flow<List<RoleEntity>>

    @Query("SELECT p.permissionKey FROM permissions p INNER JOIN roles r ON p.roleId = r.id WHERE r.code = :roleCode")
    suspend fun getPermissionsForRole(roleCode: String): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMember(member: BusinessMemberEntity)

    @Update
    suspend fun updateMember(member: BusinessMemberEntity)

    @Query("SELECT * FROM business_members WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeMembers(businessId: String): Flow<List<BusinessMemberEntity>>

    @Query("SELECT COUNT(*) FROM business_members WHERE businessId = :businessId")
    suspend fun countMembers(businessId: String): Int

    @Query("SELECT * FROM business_members WHERE id = :memberId AND businessId = :businessId LIMIT 1")
    suspend fun getMember(memberId: String, businessId: String): BusinessMemberEntity?

    @Query("DELETE FROM business_members WHERE id = :memberId AND businessId = :businessId")
    suspend fun deleteMember(memberId: String, businessId: String)
}
