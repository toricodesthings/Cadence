ALTER TABLE "users" ADD COLUMN "image" text;--> statement-breakpoint
DO $$
BEGIN
    IF to_regclass('neon_auth."user"') IS NOT NULL THEN
        UPDATE users
        SET
            image = u.image,
            settings = CASE
                WHEN u.name IS NOT NULL AND btrim(u.name) <> '' THEN
                    jsonb_set(
                        jsonb_set(settings, '{profile}', coalesce(settings -> 'profile', '{}'::jsonb), true),
                        '{profile,name}',
                        to_jsonb(btrim(u.name)),
                        true
                    )
                ELSE settings
            END
        FROM neon_auth."user" u
        WHERE u.id = users.id;
    END IF;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_event_invite_preview(p_token_hash text)
 RETURNS TABLE(event_id uuid, label text, emoji text, month_day text, started_on date, color text, owner_id uuid, owner_name text, owner_image text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT e.id, e.label, e.emoji, e.month_day, e.started_on, e.color, e.user_id, cu.settings -> 'profile' ->> 'name', cu.image
    FROM share_invites i
    JOIN personal_events e ON e.id = i.event_id
    LEFT JOIN users cu ON cu.id = e.user_id
    WHERE i.token_hash = p_token_hash AND i.expires_at > now()
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_event_owner_names(p_events uuid[])
 RETURNS TABLE(event_id uuid, owner_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT e.id, cu.settings -> 'profile' ->> 'name'
    FROM personal_events e
    JOIN event_members m ON m.event_id = e.id
    LEFT JOIN users cu ON cu.id = e.user_id
    WHERE e.id = ANY(p_events)
      AND m.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_event_people(p_event uuid)
 RETURNS TABLE(user_id uuid, name text, image text, pronouns text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT e.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', 'owner'
    FROM personal_events e
    LEFT JOIN users cu ON cu.id = e.user_id
    WHERE e.id = p_event
      AND (e.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM event_members g WHERE g.event_id = e.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
    UNION ALL
    SELECT m.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', m.role::text
    FROM event_members m
    JOIN personal_events e ON e.id = m.event_id
    LEFT JOIN users cu ON cu.id = m.user_id
    WHERE m.event_id = p_event
      AND (e.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM event_members g WHERE g.event_id = e.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_invite_preview(p_token_hash text)
 RETURNS TABLE(list_id uuid, name text, emoji text, color_accent text, owner_id uuid, owner_name text, owner_image text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT p.id, p.name, p.emoji, p.color_accent, p.user_id, cu.settings -> 'profile' ->> 'name', cu.image
    FROM share_invites i
    JOIN projects p ON p.id = i.list_id
    LEFT JOIN users cu ON cu.id = p.user_id
    WHERE i.token_hash = p_token_hash AND i.expires_at > now()
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_list_people(p_list uuid)
 RETURNS TABLE(user_id uuid, name text, image text, pronouns text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT p.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', 'owner'
    FROM projects p
    LEFT JOIN users cu ON cu.id = p.user_id
    WHERE p.id = p_list
      AND (p.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM list_members g WHERE g.list_id = p.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
    UNION ALL
    SELECT m.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', m.role::text
    FROM list_members m
    JOIN projects p ON p.id = m.list_id
    LEFT JOIN users cu ON cu.id = m.user_id
    WHERE m.list_id = p_list
      AND (p.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM list_members g WHERE g.list_id = p.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_routine_invite_preview(p_token_hash text)
 RETURNS TABLE(routine_id uuid, title text, emoji text, color_accent text, recurrence_rule text, target_time text, times jsonb, link_role text, share_mode text, owner_id uuid, owner_name text, owner_image text, people jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT h.id, h.title, h.emoji, h.color_accent, h.recurrence_rule, h.target_time, h.times,
           i.role::text, h.share_mode::text, h.user_id, cu.settings -> 'profile' ->> 'name', cu.image,
           coalesce(
               (SELECT jsonb_agg(jsonb_build_object('name', cu2.settings -> 'profile' ->> 'name', 'image', cu2.image) ORDER BY m.joined_at)
                FROM routine_members m
                LEFT JOIN users cu2 ON cu2.id = m.user_id
                WHERE m.habit_id = h.id AND m.role = 'edit'),
               '[]'::jsonb
           )
    FROM share_invites i
    JOIN habits h ON h.id = i.routine_id
    LEFT JOIN users cu ON cu.id = h.user_id
    WHERE i.token_hash = p_token_hash AND i.expires_at > now()
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_routine_people(p_habit uuid)
 RETURNS TABLE(user_id uuid, name text, image text, pronouns text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT h.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', 'owner'
    FROM habits h
    LEFT JOIN users cu ON cu.id = h.user_id
    WHERE h.id = p_habit
      AND (h.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM routine_members g WHERE g.habit_id = h.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
    UNION ALL
    SELECT m.user_id, cu.settings -> 'profile' ->> 'name', cu.image, cu.settings -> 'profile' ->> 'pronouns', m.role::text
    FROM (
        SELECT * FROM routine_members WHERE habit_id = p_habit ORDER BY joined_at ASC
    ) m
    JOIN habits h ON h.id = m.habit_id
    LEFT JOIN users cu ON cu.id = m.user_id
    WHERE (h.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid OR EXISTS (SELECT 1 FROM routine_members g WHERE g.habit_id = h.id AND g.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid))
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION cadence_routine_person_names(p_users uuid[])
 RETURNS TABLE(user_id uuid, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT cu.id, cu.settings -> 'profile' ->> 'name'
    FROM users cu
    WHERE cu.id = ANY(p_users)
      AND (
          EXISTS (
              SELECT 1 FROM habits h
              JOIN routine_members rm ON rm.habit_id = h.id
              WHERE (h.user_id = cu.id AND rm.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid)
                 OR (h.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid AND rm.user_id = cu.id)
          )
          OR EXISTS (
              SELECT 1 FROM routine_members m1
              JOIN routine_members m2 ON m1.habit_id = m2.habit_id
              WHERE m1.user_id = (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
                AND m2.user_id = cu.id
          )
      )
$function$;
