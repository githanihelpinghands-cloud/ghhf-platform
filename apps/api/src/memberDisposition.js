const quote = name => '"' + name.replaceAll('"', '""') + '"';

const disposable = new Set([
    "public.sessions.user_id",
    "public.member_profiles.user_id",
    "public.member_verifications.user_id",
    "public.member_kyc_documents.user_id",
]);

// Discover incoming foreign keys, including cascading keys. Only explicitly owned
// registration tables may be deleted by this workflow.
async function linkedRecords(client, memberId, documentIds) {
    const {rows: keys} = await client.query(`
        SELECT ns.nspname AS schema_name, rel.relname AS table_name,
               attr.attname AS column_name, target.relname AS target_table,
               target_attr.attname AS target_column, cardinality(c.conkey) AS columns
        FROM pg_constraint c
        JOIN pg_class rel ON rel.oid=c.conrelid
        JOIN pg_namespace ns ON ns.oid=rel.relnamespace
        JOIN pg_class target ON target.oid=c.confrelid
        JOIN LATERAL unnest(c.conkey,c.confkey) k(source_col,target_col) ON true
        JOIN pg_attribute attr ON attr.attrelid=c.conrelid AND attr.attnum=k.source_col
        JOIN pg_attribute target_attr ON target_attr.attrelid=c.confrelid AND target_attr.attnum=k.target_col
        WHERE c.contype='f' AND c.confrelid IN (
          'public.users'::regclass,'public.member_profiles'::regclass,
          'public.member_verifications'::regclass,'public.member_kyc_documents'::regclass
        )`);
    const dependencies = [];
    for (const key of keys) {
        const {schema_name: schema, table_name: table, column_name: column,
            target_table: target, target_column: targetColumn, columns} = key;
        const reference = [schema,table,column].join(".");
        if (target === "users" && targetColumn === "id" && columns === 1 && disposable.has(reference)) continue;
        const keysByTarget = {users:"id",member_profiles:"user_id",member_verifications:"user_id",member_kyc_documents:"user_id"};
        const targetIds = target === "member_kyc_documents"
            ? documentIds
            : [memberId];
        const result = await client.query(`
            SELECT count(*)::int AS count FROM ${quote(schema)}.${quote(table)}
            WHERE ${quote(column)} IN (
                SELECT ${quote(targetColumn)} FROM public.${quote(target)}
                WHERE ${quote(target === "member_kyc_documents" ? "id" : keysByTarget[target])}=ANY($1::uuid[])
            )
        `,[targetIds]);
        if (result.rows[0].count) dependencies.push({reference,count:result.rows[0].count});
    }
    return dependencies;
}

export async function dispositionPreview(client, id, lock = false) {
    const {rows:[member]} = await client.query(`
        SELECT u.id,u.full_name,u.active,p.membership_number,v.status,v.updated_at::text AS revision,
            EXISTS(SELECT 1 FROM audit_logs WHERE entity_type='USER' AND entity_id=u.id::text
                AND action='MEMBER_ARCHIVED') AS archived
        FROM users u JOIN member_profiles p ON p.user_id=u.id
        JOIN member_verifications v ON v.user_id=u.id
        WHERE u.id=$1 AND u.role_code='MEMBER'
        ${lock ? "FOR UPDATE OF u,p,v" : ""}
    `,[id]);
    if (!member) return null;
    const {rows: documents} = await client.query(`
        SELECT id,document_type,status,original_name,mime_type FROM member_kyc_documents
        WHERE user_id=$1 ${lock ? "FOR UPDATE" : ""}
    `,[id]);
    const protectedRecords = await linkedRecords(client,id,documents.map(document=>document.id));
    const {rows:[counts]} = await client.query(`
        WITH transactions AS (
            SELECT t.id FROM financial_transactions t
            LEFT JOIN financial_collections c ON c.id=t.collection_id
            LEFT JOIN financial_donations d ON d.id=t.donation_id
            WHERE c.payer_id=$1 OR d.donor_user_id=$1 OR t.posting_actor=$1
        )
        SELECT (SELECT count(*)::int FROM transactions) AS transactions,
               (SELECT count(*)::int FROM financial_receipts WHERE transaction_id IN (SELECT id FROM transactions)) AS receipts,
               (SELECT count(*)::int FROM his_benefit_claims WHERE claimant_id=$1)
                 +(SELECT count(*)::int FROM death_claims WHERE deceased_user_id=$1 OR requester_id=$1) AS claims,
               (SELECT count(*)::int FROM yojana_applications WHERE applicant_id=$1) AS applications
    `,[id]);
    return {...member,documents,counts,protectedRecords,
        action:member.archived?"BLOCKED":protectedRecords.length?"ARCHIVED":"DELETED"};
}

export async function applyDisposition(client, member, reason, actorId) {
    if (member.action === "BLOCKED") return {id:member.id,membershipNumber:member.membership_number,outcome:"BLOCKED",reason:"Already archived"};
    const id = member.id;
    if (member.action === "ARCHIVED") {
        await client.query("UPDATE users SET active=false,updated_at=now() WHERE id=$1",[id]);
        await client.query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[id]);
    } else {
        await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
        await client.query("DELETE FROM member_kyc_documents WHERE user_id=$1",[id]);
        await client.query("DELETE FROM member_verifications WHERE user_id=$1",[id]);
        await client.query("DELETE FROM member_profiles WHERE user_id=$1",[id]);
        await client.query("DELETE FROM users WHERE id=$1 AND role_code='MEMBER'",[id]);
    }
    const result = {id,membershipNumber:member.membership_number,outcome:member.action,previousStatus:member.status,
        documentIds:member.documents.map(document=>document.id),protectedRecords:member.protectedRecords};
    await client.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
        VALUES($1,$2,'USER',$3,$4::jsonb)`,[actorId,"MEMBER_"+member.action,id,JSON.stringify({...result,reason})]);
    return result;
}

export const activeDirectoryMember = `NOT EXISTS (SELECT 1 FROM audit_logs archive
    WHERE archive.entity_type='USER' AND archive.entity_id=u.id::text AND archive.action='MEMBER_ARCHIVED')`;
