import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://rioigalcpgeeznwkwbfj.supabase.co'
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJpb2lnYWxjcGdlZXpud2t3YmZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY5MzUwNjgsImV4cCI6MjA5MjUxMTA2OH0.LsBdkgWI7VwRXy5XcpA4oA0_qDvu4ApW5vezOvyIZrA'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
