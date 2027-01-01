export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      competing_notes: {
        Row: {
          author_participant_id: string | null
          classification: string | null
          created_at_millis: number | null
          current_status: string | null
          first_seen_date: string | null
          id: string
          last_updated_at: string | null
          note_id: string
          note_text: string | null
          our_note_id: string | null
          pipeline_run_id: string | null
          tweet_id: string
        }
        Insert: {
          author_participant_id?: string | null
          classification?: string | null
          created_at_millis?: number | null
          current_status?: string | null
          first_seen_date?: string | null
          id?: string
          last_updated_at?: string | null
          note_id: string
          note_text?: string | null
          our_note_id?: string | null
          pipeline_run_id?: string | null
          tweet_id: string
        }
        Update: {
          author_participant_id?: string | null
          classification?: string | null
          created_at_millis?: number | null
          current_status?: string | null
          first_seen_date?: string | null
          id?: string
          last_updated_at?: string | null
          note_id?: string
          note_text?: string | null
          our_note_id?: string | null
          pipeline_run_id?: string | null
          tweet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competing_notes_our_note_id_fkey"
            columns: ["our_note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
          {
            foreignKeyName: "competing_notes_pipeline_run_id_fkey"
            columns: ["pipeline_run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_note_origin_counts: {
        Row: {
          day: string
          helpful_other_ai: number
          helpful_ours: number
          helpful_total: number
          last_synced_at: string
        }
        Insert: {
          day: string
          helpful_other_ai: number
          helpful_ours: number
          helpful_total: number
          last_synced_at?: string
        }
        Update: {
          day?: string
          helpful_other_ai?: number
          helpful_ours?: number
          helpful_total?: number
          last_synced_at?: string
        }
        Relationships: []
      }
      everything_admins: {
        Row: {
          added_at: string
          email: string
          reviewer: string | null
        }
        Insert: {
          added_at?: string
          email: string
          reviewer?: string | null
        }
        Update: {
          added_at?: string
          email?: string
          reviewer?: string | null
        }
        Relationships: []
      }
      everything_assignments: {
        Row: {
          deadline: string
          ended_at: string | null
          id: string
          item_id: string
          notewriter_id: string
          outcome: string | null
          reader_request: boolean
          reason: string | null
          started_at: string
          summary: Json | null
        }
        Insert: {
          deadline: string
          ended_at?: string | null
          id?: string
          item_id: string
          notewriter_id: string
          outcome?: string | null
          reader_request: boolean
          reason?: string | null
          started_at?: string
          summary?: Json | null
        }
        Update: {
          deadline?: string
          ended_at?: string | null
          id?: string
          item_id?: string
          notewriter_id?: string
          outcome?: string | null
          reader_request?: boolean
          reason?: string | null
          started_at?: string
          summary?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_assignments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_assignments_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_assignments_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_best_notes: {
        Row: {
          added_at: string
          comment: string | null
          note_id: string
          position: number
        }
        Insert: {
          added_at?: string
          comment?: string | null
          note_id: string
          position: number
        }
        Update: {
          added_at?: string
          comment?: string | null
          note_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "everything_best_notes_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claims: {
        Row: {
          claim: string
          context_paragraph: string | null
          context_quote: string | null
          context_url: string | null
          created_at: string
          created_by: string | null
          end_seconds: number | null
          id: string
          image_urls: Json
          item_id: string
          judgement: string
          quote_updated_at: string | null
          start_seconds: number | null
          status: string
          status_reason: string | null
          updated_quote: string | null
        }
        Insert: {
          claim: string
          context_paragraph?: string | null
          context_quote?: string | null
          context_url?: string | null
          created_at?: string
          created_by?: string | null
          end_seconds?: number | null
          id?: string
          image_urls?: Json
          item_id: string
          judgement: string
          quote_updated_at?: string | null
          start_seconds?: number | null
          status?: string
          status_reason?: string | null
          updated_quote?: string | null
        }
        Update: {
          claim?: string
          context_paragraph?: string | null
          context_quote?: string | null
          context_url?: string | null
          created_at?: string
          created_by?: string | null
          end_seconds?: number | null
          id?: string
          image_urls?: Json
          item_id?: string
          judgement?: string
          quote_updated_at?: string | null
          start_seconds?: number | null
          status?: string
          status_reason?: string | null
          updated_quote?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_claims_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_drafts: {
        Row: {
          claim: string
          context_paragraph: string | null
          created_at: string
          id: string
          item_id: string
          kind: string
          note: string
          note_id: string | null
          outcome: string
          passage: string
          posted_as: string | null
          proposed_note: string | null
          proposed_sources: Json | null
          reasoning: string
          review_note: string | null
          review_note_at: string | null
          review_note_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          run_id: string | null
          sources: Json
          status: string
          updated_at: string
          verdict: string | null
          video_timing: Json | null
        }
        Insert: {
          claim: string
          context_paragraph?: string | null
          created_at?: string
          id?: string
          item_id: string
          kind: string
          note?: string
          note_id?: string | null
          outcome: string
          passage: string
          posted_as?: string | null
          proposed_note?: string | null
          proposed_sources?: Json | null
          reasoning: string
          review_note?: string | null
          review_note_at?: string | null
          review_note_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id?: string | null
          sources?: Json
          status: string
          updated_at?: string
          verdict?: string | null
          video_timing?: Json | null
        }
        Update: {
          claim?: string
          context_paragraph?: string | null
          created_at?: string
          id?: string
          item_id?: string
          kind?: string
          note?: string
          note_id?: string | null
          outcome?: string
          passage?: string
          posted_as?: string | null
          proposed_note?: string | null
          proposed_sources?: Json | null
          reasoning?: string
          review_note?: string | null
          review_note_at?: string | null
          review_note_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id?: string | null
          sources?: Json
          status?: string
          updated_at?: string
          verdict?: string | null
          video_timing?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_drafts_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_drafts_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_drafts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "everything_pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_events: {
        Row: {
          actor: string
          at: string
          data: Json
          draft_id: string | null
          id: number
          item_id: string | null
          note_id: string | null
          type: string
        }
        Insert: {
          actor: string
          at?: string
          data?: Json
          draft_id?: string | null
          id?: never
          item_id?: string | null
          note_id?: string | null
          type: string
        }
        Update: {
          actor?: string
          at?: string
          data?: Json
          draft_id?: string | null
          id?: never
          item_id?: string | null
          note_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_events_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "everything_claude_drafts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_few_shot_examples: {
        Row: {
          added_at: string
          added_by: string
          draft_id: string
        }
        Insert: {
          added_at?: string
          added_by: string
          draft_id: string
        }
        Update: {
          added_at?: string
          added_by?: string
          draft_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_few_shot_examples_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: true
            referencedRelation: "everything_claude_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_judgements: {
        Row: {
          draft_id: string
          judged_at: string
          note: string
          p_helpful: number
          p_impactful: number
          reasoning: string
        }
        Insert: {
          draft_id: string
          judged_at?: string
          note: string
          p_helpful: number
          p_impactful: number
          reasoning: string
        }
        Update: {
          draft_id?: string
          judged_at?: string
          note?: string
          p_helpful?: number
          p_impactful?: number
          reasoning?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_judgements_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: true
            referencedRelation: "everything_claude_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_runs: {
        Row: {
          api_cost_usd: number | null
          draft_id: string | null
          ended_at: string
          everything_pipeline_run_id: string | null
          id: string
          model: string | null
          model_usage: Json | null
          notewriter: string | null
          pipeline_run_id: string | null
          run_dir: string
          started_at: string
          subagent_calls: number | null
          tags: string[]
          tool_calls: Json | null
          turns: number | null
        }
        Insert: {
          api_cost_usd?: number | null
          draft_id?: string | null
          ended_at?: string
          everything_pipeline_run_id?: string | null
          id?: string
          model?: string | null
          model_usage?: Json | null
          notewriter?: string | null
          pipeline_run_id?: string | null
          run_dir: string
          started_at: string
          subagent_calls?: number | null
          tags: string[]
          tool_calls?: Json | null
          turns?: number | null
        }
        Update: {
          api_cost_usd?: number | null
          draft_id?: string | null
          ended_at?: string
          everything_pipeline_run_id?: string | null
          id?: string
          model?: string | null
          model_usage?: Json | null
          notewriter?: string | null
          pipeline_run_id?: string | null
          run_dir?: string
          started_at?: string
          subagent_calls?: number | null
          tags?: string[]
          tool_calls?: Json | null
          turns?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_runs_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "everything_claude_drafts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_runs_everything_pipeline_run_id_fkey"
            columns: ["everything_pipeline_run_id"]
            isOneToOne: false
            referencedRelation: "everything_pipeline_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_runs_notewriter_fkey"
            columns: ["notewriter"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_runs_notewriter_fkey"
            columns: ["notewriter"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_runs_pipeline_run_id_fkey"
            columns: ["pipeline_run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_skips: {
        Row: {
          at: string
          draft_id: string
          reviewer: string
        }
        Insert: {
          at?: string
          draft_id: string
          reviewer: string
        }
        Update: {
          at?: string
          draft_id?: string
          reviewer?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_skips_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "everything_claude_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_claude_usage: {
        Row: {
          at: string
          id: number
          notewriter: string | null
          weekly: number
          weekly_resets_at: string | null
        }
        Insert: {
          at?: string
          id?: never
          notewriter?: string | null
          weekly: number
          weekly_resets_at?: string | null
        }
        Update: {
          at?: string
          id?: never
          notewriter?: string | null
          weekly?: number
          weekly_resets_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_claude_usage_notewriter_fkey"
            columns: ["notewriter"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_claude_usage_notewriter_fkey"
            columns: ["notewriter"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_demand_queued: {
        Row: {
          kind: string
          page_url: string
          queued: boolean
          queued_at: string
          readers: number
        }
        Insert: {
          kind: string
          page_url: string
          queued?: boolean
          queued_at?: string
          readers: number
        }
        Update: {
          kind?: string
          page_url?: string
          queued?: boolean
          queued_at?: string
          readers?: number
        }
        Relationships: []
      }
      everything_donations: {
        Row: {
          amount_if_helpful: number | null
          amount_if_not_helpful: number | null
          amount_usd: number | null
          charity: string
          created_at: string
          id: string
          priced_vote: number | null
          vote_id: string
        }
        Insert: {
          amount_if_helpful?: number | null
          amount_if_not_helpful?: number | null
          amount_usd?: number | null
          charity: string
          created_at?: string
          id?: string
          priced_vote?: number | null
          vote_id: string
        }
        Update: {
          amount_if_helpful?: number | null
          amount_if_not_helpful?: number | null
          amount_usd?: number | null
          charity?: string
          created_at?: string
          id?: string
          priced_vote?: number | null
          vote_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_donations_vote_id_fkey"
            columns: ["vote_id"]
            isOneToOne: true
            referencedRelation: "everything_votes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_events: {
        Row: {
          created_at: string
          device_id: string
          event: string
          id: string
          platform: string
          props: Json
          user_id: string | null
        }
        Insert: {
          created_at?: string
          device_id: string
          event: string
          id?: string
          platform: string
          props?: Json
          user_id?: string | null
        }
        Update: {
          created_at?: string
          device_id?: string
          event?: string
          id?: string
          platform?: string
          props?: Json
          user_id?: string | null
        }
        Relationships: []
      }
      everything_feed_schedule: {
        Row: {
          dispatched_at: string | null
          failures_reported_through: string
          id: boolean
          next_run_at: string | null
          next_run_reason: string | null
        }
        Insert: {
          dispatched_at?: string | null
          failures_reported_through?: string
          id?: boolean
          next_run_at?: string | null
          next_run_reason?: string | null
        }
        Update: {
          dispatched_at?: string | null
          failures_reported_through?: string
          id?: boolean
          next_run_at?: string | null
          next_run_reason?: string | null
        }
        Relationships: []
      }
      everything_item_captures: {
        Row: {
          full_text: string | null
          item_id: string
          title: string | null
          updated_at: string
        }
        Insert: {
          full_text?: string | null
          item_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          full_text?: string | null
          item_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_item_captures_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_items: {
        Row: {
          caption_cues: Json | null
          checked_scope: string | null
          created_at: string
          demanded_at: string | null
          error: string | null
          first_checked_at: string | null
          flagged_at: string | null
          flagged_reason: string | null
          full_text: string | null
          id: string
          list_all_count: number
          list_date: string | null
          list_open: boolean
          list_rank: number
          list_readers: number
          list_requested: boolean
          list_team_count: number
          priority: number
          processed_at: string | null
          progress: Json | null
          project_id: string | null
          published_at: string | null
          published_time: string | null
          queued_at: string | null
          request_steer: string | null
          requested_since: string | null
          retries: number
          skip_reason: string | null
          source: string
          started_at: string | null
          status: string
          text_captured: boolean
          title: string | null
          update_recheck_at: string | null
          url: string
        }
        Insert: {
          caption_cues?: Json | null
          checked_scope?: string | null
          created_at?: string
          demanded_at?: string | null
          error?: string | null
          first_checked_at?: string | null
          flagged_at?: string | null
          flagged_reason?: string | null
          full_text?: string | null
          id?: string
          list_all_count?: number
          list_date?: string | null
          list_open?: boolean
          list_rank?: number
          list_readers?: number
          list_requested?: boolean
          list_team_count?: number
          priority?: number
          processed_at?: string | null
          progress?: Json | null
          project_id?: string | null
          published_at?: string | null
          published_time?: string | null
          queued_at?: string | null
          request_steer?: string | null
          requested_since?: string | null
          retries?: number
          skip_reason?: string | null
          source: string
          started_at?: string | null
          status?: string
          text_captured?: boolean
          title?: string | null
          update_recheck_at?: string | null
          url: string
        }
        Update: {
          caption_cues?: Json | null
          checked_scope?: string | null
          created_at?: string
          demanded_at?: string | null
          error?: string | null
          first_checked_at?: string | null
          flagged_at?: string | null
          flagged_reason?: string | null
          full_text?: string | null
          id?: string
          list_all_count?: number
          list_date?: string | null
          list_open?: boolean
          list_rank?: number
          list_readers?: number
          list_requested?: boolean
          list_team_count?: number
          priority?: number
          processed_at?: string | null
          progress?: Json | null
          project_id?: string | null
          published_at?: string | null
          published_time?: string | null
          queued_at?: string | null
          request_steer?: string | null
          requested_since?: string | null
          retries?: number
          skip_reason?: string | null
          source?: string
          started_at?: string | null
          status?: string
          text_captured?: boolean
          title?: string | null
          update_recheck_at?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "everything_follow_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "everything_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_leaderboard_declines: {
        Row: {
          declined_at: string
          declined_by: string
          note_id: string
        }
        Insert: {
          declined_at?: string
          declined_by: string
          note_id: string
        }
        Update: {
          declined_at?: string
          declined_by?: string
          note_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_leaderboard_declines_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_link_visits: {
        Row: {
          feed_url: string | null
          id: string
          item_id: string | null
          page_url: string | null
          reader_hash: string | null
          url: string
          visited_at: string
        }
        Insert: {
          feed_url?: string | null
          id?: string
          item_id?: string | null
          page_url?: string | null
          reader_hash?: string | null
          url: string
          visited_at?: string
        }
        Update: {
          feed_url?: string | null
          id?: string
          item_id?: string | null
          page_url?: string | null
          reader_hash?: string | null
          url?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_link_visits_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_minisite_jobs: {
        Row: {
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          kind: string
          minisite_id: string | null
          requested_by: string | null
          result: Json | null
          started_at: string | null
          status: string
          url: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          minisite_id?: string | null
          requested_by?: string | null
          result?: Json | null
          started_at?: string | null
          status?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          minisite_id?: string | null
          requested_by?: string | null
          result?: Json | null
          started_at?: string | null
          status?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_minisite_jobs_minisite_id_fkey"
            columns: ["minisite_id"]
            isOneToOne: false
            referencedRelation: "everything_minisites"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_minisites: {
        Row: {
          byline: string | null
          content: string
          created_at: string
          created_by: string | null
          description: string
          features: string[]
          id: string
          image_url: string | null
          item_id: string
          published_at: string | null
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          byline?: string | null
          content: string
          created_at?: string
          created_by?: string | null
          description?: string
          features?: string[]
          id?: string
          image_url?: string | null
          item_id: string
          published_at?: string | null
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          byline?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          description?: string
          features?: string[]
          id?: string
          image_url?: string | null
          item_id?: string
          published_at?: string | null
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_minisites_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_corrections: {
        Row: {
          corrected_at: string
          evidence_url: string
          note_id: string
        }
        Insert: {
          corrected_at?: string
          evidence_url: string
          note_id: string
        }
        Update: {
          corrected_at?: string
          evidence_url?: string
          note_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_corrections_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_not_needed: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string
          claim_id: string
          created_at: string
          helpful_count: number
          id: string
          not_helpful_count: number
          somewhat_helpful_count: number
          status: string
        }
        Insert: {
          author_id?: string | null
          author_name?: string | null
          body: string
          claim_id: string
          created_at?: string
          helpful_count?: number
          id?: string
          not_helpful_count?: number
          somewhat_helpful_count?: number
          status?: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          body?: string
          claim_id?: string
          created_at?: string
          helpful_count?: number
          id?: string
          not_helpful_count?: number
          somewhat_helpful_count?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_not_needed_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "everything_claims"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_not_needed_votes: {
        Row: {
          created_at: string
          entry_id: string
          vote: number
          voter_id: string
        }
        Insert: {
          created_at?: string
          entry_id: string
          vote: number
          voter_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          vote?: number
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_not_needed_votes_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "everything_note_not_needed"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_recommendations: {
        Row: {
          added_at: string
          comment: string | null
          moved_at: string | null
          note_id: string
          position: number
          removed_at: string | null
          removed_reason: string | null
        }
        Insert: {
          added_at?: string
          comment?: string | null
          moved_at?: string | null
          note_id: string
          position: number
          removed_at?: string | null
          removed_reason?: string | null
        }
        Update: {
          added_at?: string
          comment?: string | null
          moved_at?: string | null
          note_id?: string
          position?: number
          removed_at?: string | null
          removed_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_recommendations_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_requests: {
        Row: {
          client_token: string | null
          created_at: string
          feed_url: string | null
          id: string
          item_id: string | null
          page_text: string | null
          page_title: string
          page_url: string
          passage_question_id: string | null
          selection: string | null
          status: string
          status_reason: string | null
          steer: string | null
          user_id: string | null
        }
        Insert: {
          client_token?: string | null
          created_at?: string
          feed_url?: string | null
          id?: string
          item_id?: string | null
          page_text?: string | null
          page_title?: string
          page_url: string
          passage_question_id?: string | null
          selection?: string | null
          status?: string
          status_reason?: string | null
          steer?: string | null
          user_id?: string | null
        }
        Update: {
          client_token?: string | null
          created_at?: string
          feed_url?: string | null
          id?: string
          item_id?: string | null
          page_text?: string | null
          page_title?: string
          page_url?: string
          passage_question_id?: string | null
          selection?: string | null
          status?: string
          status_reason?: string | null
          steer?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_note_requests_passage_question_id_fkey"
            columns: ["passage_question_id"]
            isOneToOne: true
            referencedRelation: "everything_passage_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_sources: {
        Row: {
          created_at: string
          explanation: string | null
          id: string
          note_id: string
          quote: string | null
          sort_order: number
          url: string
        }
        Insert: {
          created_at?: string
          explanation?: string | null
          id?: string
          note_id: string
          quote?: string | null
          sort_order?: number
          url: string
        }
        Update: {
          created_at?: string
          explanation?: string | null
          id?: string
          note_id?: string
          quote?: string | null
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_sources_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_note_x_marks: {
        Row: {
          mark: string
          marked_at: string
          marked_by: string | null
          note_id: string
          published_at: string | null
          scheduled_for: string | null
          tweet_url: string | null
          typefully_draft_id: string | null
        }
        Insert: {
          mark: string
          marked_at?: string
          marked_by?: string | null
          note_id: string
          published_at?: string | null
          scheduled_for?: string | null
          tweet_url?: string | null
          typefully_draft_id?: string | null
        }
        Update: {
          mark?: string
          marked_at?: string
          marked_by?: string | null
          note_id?: string
          published_at?: string | null
          scheduled_for?: string | null
          tweet_url?: string | null
          typefully_draft_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_note_x_marks_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_notes: {
        Row: {
          author_id: string | null
          author_name: string | null
          claim_id: string | null
          created_at: string
          feed_band: string | null
          feed_best_key: number[] | null
          feed_content_key: number[] | null
          feed_helpful_key: number[] | null
          feed_item_id: string | null
          feed_needs_key: number[] | null
          feed_project_id: string | null
          feed_recent_key: number[] | null
          feed_votes: number | null
          helpful_count: number
          id: string
          improved_from_note_id: string | null
          not_helpful_count: number
          note: string
          notewriter_id: string | null
          p_helpful: number | null
          p_helpful_after_helpful: number | null
          somewhat_helpful_count: number
          status: string
          x_note_id: string | null
        }
        Insert: {
          author_id?: string | null
          author_name?: string | null
          claim_id?: string | null
          created_at?: string
          feed_band?: string | null
          feed_best_key?: number[] | null
          feed_content_key?: number[] | null
          feed_helpful_key?: number[] | null
          feed_item_id?: string | null
          feed_needs_key?: number[] | null
          feed_project_id?: string | null
          feed_recent_key?: number[] | null
          feed_votes?: number | null
          helpful_count?: number
          id?: string
          improved_from_note_id?: string | null
          not_helpful_count?: number
          note: string
          notewriter_id?: string | null
          p_helpful?: number | null
          p_helpful_after_helpful?: number | null
          somewhat_helpful_count?: number
          status?: string
          x_note_id?: string | null
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          claim_id?: string | null
          created_at?: string
          feed_band?: string | null
          feed_best_key?: number[] | null
          feed_content_key?: number[] | null
          feed_helpful_key?: number[] | null
          feed_item_id?: string | null
          feed_needs_key?: number[] | null
          feed_project_id?: string | null
          feed_recent_key?: number[] | null
          feed_votes?: number | null
          helpful_count?: number
          id?: string
          improved_from_note_id?: string | null
          not_helpful_count?: number
          note?: string
          notewriter_id?: string | null
          p_helpful?: number | null
          p_helpful_after_helpful?: number | null
          somewhat_helpful_count?: number
          status?: string
          x_note_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_notes_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "everything_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_notes_improved_from_note_id_fkey"
            columns: ["improved_from_note_id"]
            isOneToOne: false
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_notes_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_notes_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_notes_x_note_id_fkey"
            columns: ["x_note_id"]
            isOneToOne: true
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
        ]
      }
      everything_notewriter_keys: {
        Row: {
          created_at: string
          key_hash: string
          last_used_at: string | null
          notewriter_id: string
          revoked_at: string | null
        }
        Insert: {
          created_at?: string
          key_hash: string
          last_used_at?: string | null
          notewriter_id: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          key_hash?: string
          last_used_at?: string | null
          notewriter_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_notewriter_keys_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_notewriter_keys_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_notewriters: {
        Row: {
          contact: string | null
          cooldown_until: string | null
          created_at: string
          disabled_at: string | null
          disabled_reason: string | null
          every_minutes: number | null
          failures_in_a_row: number
          id: string
          last_seen_at: string | null
          lease_minutes: number
          max_open: number | null
          name: string
          notes_per_day: number | null
          outside: boolean
          owner: string
          silence_warned_for: string | null
          takes_reader_requests: boolean
          x_accounts: string[]
        }
        Insert: {
          contact?: string | null
          cooldown_until?: string | null
          created_at?: string
          disabled_at?: string | null
          disabled_reason?: string | null
          every_minutes?: number | null
          failures_in_a_row?: number
          id: string
          last_seen_at?: string | null
          lease_minutes?: number
          max_open?: number | null
          name: string
          notes_per_day?: number | null
          outside?: boolean
          owner: string
          silence_warned_for?: string | null
          takes_reader_requests?: boolean
          x_accounts?: string[]
        }
        Update: {
          contact?: string | null
          cooldown_until?: string | null
          created_at?: string
          disabled_at?: string | null
          disabled_reason?: string | null
          every_minutes?: number | null
          failures_in_a_row?: number
          id?: string
          last_seen_at?: string | null
          lease_minutes?: number
          max_open?: number | null
          name?: string
          notes_per_day?: number | null
          outside?: boolean
          owner?: string
          silence_warned_for?: string | null
          takes_reader_requests?: boolean
          x_accounts?: string[]
        }
        Relationships: []
      }
      everything_passage_highlight_votes: {
        Row: {
          created_at: string
          entry_id: string
          vote: number
          voter_id: string
        }
        Insert: {
          created_at?: string
          entry_id: string
          vote: number
          voter_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          vote?: number
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_passage_highlight_votes_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "everything_passage_highlights"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_passage_highlights: {
        Row: {
          author_id: string | null
          author_name: string | null
          context_paragraph: string
          created_at: string
          helpful_count: number
          id: string
          item_id: string
          kind: string
          not_helpful_count: number
          probability: number | null
          quote: string
          somewhat_helpful_count: number
          statement: string
        }
        Insert: {
          author_id?: string | null
          author_name?: string | null
          context_paragraph: string
          created_at?: string
          helpful_count?: number
          id?: string
          item_id: string
          kind: string
          not_helpful_count?: number
          probability?: number | null
          quote: string
          somewhat_helpful_count?: number
          statement: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          context_paragraph?: string
          created_at?: string
          helpful_count?: number
          id?: string
          item_id?: string
          kind?: string
          not_helpful_count?: number
          probability?: number | null
          quote?: string
          somewhat_helpful_count?: number
          statement?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_passage_highlights_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_passage_questions: {
        Row: {
          answer: string | null
          answered_at: string | null
          author_id: string
          cost_usd: number
          created_at: string
          draft: Json | null
          draft_outcome: string | null
          draft_posted_id: string | null
          error: string | null
          id: string
          item_id: string
          model: string | null
          passage: string
          question: string
          started_at: string | null
          status: string
        }
        Insert: {
          answer?: string | null
          answered_at?: string | null
          author_id: string
          cost_usd?: number
          created_at?: string
          draft?: Json | null
          draft_outcome?: string | null
          draft_posted_id?: string | null
          error?: string | null
          id?: string
          item_id: string
          model?: string | null
          passage: string
          question: string
          started_at?: string | null
          status?: string
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          author_id?: string
          cost_usd?: number
          created_at?: string
          draft?: Json | null
          draft_outcome?: string | null
          draft_posted_id?: string | null
          error?: string | null
          id?: string
          item_id?: string
          model?: string | null
          passage?: string
          question?: string
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_passage_questions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_pipeline_runs: {
        Row: {
          ab_test_picks: Json | null
          bot_config: Json | null
          bot_name: string | null
          claim_id: string | null
          cost: number | null
          created_at: string
          final_stage: string | null
          id: string
          item_id: string | null
          kind: string
          logs: Json | null
          outcome: string | null
          outcome_reason: string | null
          work_priority: string | null
        }
        Insert: {
          ab_test_picks?: Json | null
          bot_config?: Json | null
          bot_name?: string | null
          claim_id?: string | null
          cost?: number | null
          created_at?: string
          final_stage?: string | null
          id?: string
          item_id?: string | null
          kind?: string
          logs?: Json | null
          outcome?: string | null
          outcome_reason?: string | null
          work_priority?: string | null
        }
        Update: {
          ab_test_picks?: Json | null
          bot_config?: Json | null
          bot_name?: string | null
          claim_id?: string | null
          cost?: number | null
          created_at?: string
          final_stage?: string | null
          id?: string
          item_id?: string | null
          kind?: string
          logs?: Json | null
          outcome?: string | null
          outcome_reason?: string | null
          work_priority?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_pipeline_runs_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: false
            referencedRelation: "everything_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_pipeline_runs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_projects: {
        Row: {
          avatar_refreshed_at: string | null
          avatar_url: string | null
          created_at: string
          description: string | null
          feed_url: string | null
          id: string
          list_rank: number
          name: string
          priority_until: string | null
          slug: string
          sort_order: number
          top_posts_attempted_at: string | null
          top_posts_refreshed_at: string | null
          x_handle: string | null
          x_handle_checked_at: string | null
          x_handle_checked_by: string | null
          x_handle_evidence: string | null
          x_handle_status: string | null
        }
        Insert: {
          avatar_refreshed_at?: string | null
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          feed_url?: string | null
          id?: string
          list_rank?: number
          name: string
          priority_until?: string | null
          slug: string
          sort_order?: number
          top_posts_attempted_at?: string | null
          top_posts_refreshed_at?: string | null
          x_handle?: string | null
          x_handle_checked_at?: string | null
          x_handle_checked_by?: string | null
          x_handle_evidence?: string | null
          x_handle_status?: string | null
        }
        Update: {
          avatar_refreshed_at?: string | null
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          feed_url?: string | null
          id?: string
          list_rank?: number
          name?: string
          priority_until?: string | null
          slug?: string
          sort_order?: number
          top_posts_attempted_at?: string | null
          top_posts_refreshed_at?: string | null
          x_handle?: string | null
          x_handle_checked_at?: string | null
          x_handle_checked_by?: string | null
          x_handle_evidence?: string | null
          x_handle_status?: string | null
        }
        Relationships: []
      }
      everything_quote_changes: {
        Row: {
          claim_id: string
          found_at: string
          judged_at: string | null
          new_text: string
          now_reads: string | null
          old_quote: string
          old_text: string
          reasoning: string | null
          verdict: string | null
        }
        Insert: {
          claim_id: string
          found_at?: string
          judged_at?: string | null
          new_text: string
          now_reads?: string | null
          old_quote: string
          old_text: string
          reasoning?: string | null
          verdict?: string | null
        }
        Update: {
          claim_id?: string
          found_at?: string
          judged_at?: string | null
          new_text?: string
          now_reads?: string | null
          old_quote?: string
          old_text?: string
          reasoning?: string | null
          verdict?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_quote_changes_claim_id_fkey"
            columns: ["claim_id"]
            isOneToOne: true
            referencedRelation: "everything_claims"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_rater_prefs: {
        Row: {
          show_on_leaderboard: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          show_on_leaderboard?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          show_on_leaderboard?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      everything_read_failures: {
        Row: {
          at: string
          id: number
          item_id: string
          reason: string
          reported_at: string | null
        }
        Insert: {
          at?: string
          id?: number
          item_id: string
          reason: string
          reported_at?: string | null
        }
        Update: {
          at?: string
          id?: number
          item_id?: string
          reason?: string
          reported_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_read_failures_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_reservations: {
        Row: {
          deadline: string
          ended_at: string | null
          id: string
          item_id: string
          notewriter_id: string
          outcome: string | null
          place: number
          reason: string | null
          requested: boolean
          started_at: string
          summary: Json | null
        }
        Insert: {
          deadline: string
          ended_at?: string | null
          id?: string
          item_id: string
          notewriter_id: string
          outcome?: string | null
          place: number
          reason?: string | null
          requested: boolean
          started_at?: string
          summary?: Json | null
        }
        Update: {
          deadline?: string
          ended_at?: string | null
          id?: string
          item_id?: string
          notewriter_id?: string
          outcome?: string | null
          place?: number
          reason?: string | null
          requested?: boolean
          started_at?: string
          summary?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_reservations_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "everything_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_reservations_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriter_health"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "everything_reservations_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_safari_waitlist: {
        Row: {
          created_at: string
          email: string
          id: number
        }
        Insert: {
          created_at?: string
          email: string
          id?: never
        }
        Update: {
          created_at?: string
          email?: string
          id?: never
        }
        Relationships: []
      }
      everything_review_notes: {
        Row: {
          note_id: string
          text: string
          written_at: string
          written_by: string
        }
        Insert: {
          note_id: string
          text: string
          written_at?: string
          written_by: string
        }
        Update: {
          note_id?: string
          text?: string
          written_at?: string
          written_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_review_notes_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_slack_announcements: {
        Row: {
          channel: string
          posted_at: string
          subject_id: string
        }
        Insert: {
          channel: string
          posted_at?: string
          subject_id: string
        }
        Update: {
          channel?: string
          posted_at?: string
          subject_id?: string
        }
        Relationships: []
      }
      everything_top_posts: {
        Row: {
          feed_url: string
          id: string
          popularity: number
          published_at: string | null
          rank: number
          source: string
          title: string | null
          url: string
        }
        Insert: {
          feed_url: string
          id?: string
          popularity: number
          published_at?: string | null
          rank: number
          source: string
          title?: string | null
          url: string
        }
        Update: {
          feed_url?: string
          id?: string
          popularity?: number
          published_at?: string | null
          rank?: number
          source?: string
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      everything_vote_history: {
        Row: {
          action: string
          at: string
          id: number
          new_vote: number | null
          old_vote: number | null
          target_id: string
          vote_table: string
          voter_id: string
        }
        Insert: {
          action: string
          at?: string
          id?: never
          new_vote?: number | null
          old_vote?: number | null
          target_id: string
          vote_table: string
          voter_id: string
        }
        Update: {
          action?: string
          at?: string
          id?: never
          new_vote?: number | null
          old_vote?: number | null
          target_id?: string
          vote_table?: string
          voter_id?: string
        }
        Relationships: []
      }
      everything_votes: {
        Row: {
          created_at: string
          id: string
          note_id: string
          platform: string | null
          reasoning: string | null
          updated_at: string
          vote: number
          voter_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          note_id: string
          platform?: string | null
          reasoning?: string | null
          updated_at?: string
          vote: number
          voter_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note_id?: string
          platform?: string | null
          reasoning?: string | null
          updated_at?: string
          vote?: number
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "everything_votes_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_x_post_requests: {
        Row: {
          claimed_at: string | null
          done_at: string | null
          error: string | null
          id: string
          note_id: string
          reply_text: string
          requested_at: string
          requested_by: string
          status: string
          tweet_text: string
          typefully_draft_id: string | null
        }
        Insert: {
          claimed_at?: string | null
          done_at?: string | null
          error?: string | null
          id?: string
          note_id: string
          reply_text?: string
          requested_at?: string
          requested_by: string
          status?: string
          tweet_text: string
          typefully_draft_id?: string | null
        }
        Update: {
          claimed_at?: string | null
          done_at?: string | null
          error?: string | null
          id?: string
          note_id?: string
          reply_text?: string
          requested_at?: string
          requested_by?: string
          status?: string
          tweet_text?: string
          typefully_draft_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "everything_x_post_requests_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "everything_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      everything_youtube_channels: {
        Row: {
          channel_id: string
          feed_url: string
          listed_at: string | null
          notified_at: string | null
          subscribed_at: string | null
          title: string
          uploads: Json
        }
        Insert: {
          channel_id: string
          feed_url: string
          listed_at?: string | null
          notified_at?: string | null
          subscribed_at?: string | null
          title: string
          uploads?: Json
        }
        Update: {
          channel_id?: string
          feed_url?: string
          listed_at?: string | null
          notified_at?: string | null
          subscribed_at?: string | null
          title?: string
          uploads?: Json
        }
        Relationships: []
      }
      feed_tweet_views: {
        Row: {
          bookmarks: number | null
          impressions: number | null
          likes: number | null
          observed_at: string
          quotes: number | null
          replies: number | null
          retweets: number | null
          tier: string
          tweet_id: number
          views_to_come: number | null
          xl_rank: number
        }
        Insert: {
          bookmarks?: number | null
          impressions?: number | null
          likes?: number | null
          observed_at: string
          quotes?: number | null
          replies?: number | null
          retweets?: number | null
          tier: string
          tweet_id: number
          views_to_come?: number | null
          xl_rank: number
        }
        Update: {
          bookmarks?: number | null
          impressions?: number | null
          likes?: number | null
          observed_at?: string
          quotes?: number | null
          replies?: number | null
          retweets?: number | null
          tier?: string
          tweet_id?: number
          views_to_come?: number | null
          xl_rank?: number
        }
        Relationships: []
      }
      feed_tweets: {
        Row: {
          author_description: string | null
          author_followers: number | null
          author_handle: string | null
          author_id: string | null
          author_name: string | null
          author_tweet_count: number | null
          bookmarks: number | null
          first_seen_at: string
          first_seen_feed_size: string | null
          first_seen_impressions: number | null
          has_photo: boolean | null
          has_video: boolean | null
          impressions: number | null
          last_seen_at: string
          likes: number | null
          media: Json | null
          media_count: number | null
          posted_at: string | null
          quotes: number | null
          raw_tweet: Json | null
          referenced_tweet_data: Json | null
          referenced_tweets: Json | null
          replies: number | null
          retweets: number | null
          text: string | null
          tweet_id: string
          video_duration_ms: number | null
        }
        Insert: {
          author_description?: string | null
          author_followers?: number | null
          author_handle?: string | null
          author_id?: string | null
          author_name?: string | null
          author_tweet_count?: number | null
          bookmarks?: number | null
          first_seen_at?: string
          first_seen_feed_size?: string | null
          first_seen_impressions?: number | null
          has_photo?: boolean | null
          has_video?: boolean | null
          impressions?: number | null
          last_seen_at?: string
          likes?: number | null
          media?: Json | null
          media_count?: number | null
          posted_at?: string | null
          quotes?: number | null
          raw_tweet?: Json | null
          referenced_tweet_data?: Json | null
          referenced_tweets?: Json | null
          replies?: number | null
          retweets?: number | null
          text?: string | null
          tweet_id: string
          video_duration_ms?: number | null
        }
        Update: {
          author_description?: string | null
          author_followers?: number | null
          author_handle?: string | null
          author_id?: string | null
          author_name?: string | null
          author_tweet_count?: number | null
          bookmarks?: number | null
          first_seen_at?: string
          first_seen_feed_size?: string | null
          first_seen_impressions?: number | null
          has_photo?: boolean | null
          has_video?: boolean | null
          impressions?: number | null
          last_seen_at?: string
          likes?: number | null
          media?: Json | null
          media_count?: number | null
          posted_at?: string | null
          quotes?: number | null
          raw_tweet?: Json | null
          referenced_tweet_data?: Json | null
          referenced_tweets?: Json | null
          replies?: number | null
          retweets?: number | null
          text?: string | null
          tweet_id?: string
          video_duration_ms?: number | null
        }
        Relationships: []
      }
      feed_view_posts: {
        Row: {
          author_followers: number | null
          author_id: string | null
          author_tweet_count: number | null
          author_verified_type: string | null
          has_photo: boolean
          has_video: boolean
          lang: string | null
          posted_at: string
          referenced_type: string | null
          text: string | null
          tweet_id: number
          video_duration_ms: number | null
        }
        Insert: {
          author_followers?: number | null
          author_id?: string | null
          author_tweet_count?: number | null
          author_verified_type?: string | null
          has_photo: boolean
          has_video: boolean
          lang?: string | null
          posted_at: string
          referenced_type?: string | null
          text?: string | null
          tweet_id: number
          video_duration_ms?: number | null
        }
        Update: {
          author_followers?: number | null
          author_id?: string | null
          author_tweet_count?: number | null
          author_verified_type?: string | null
          has_photo?: boolean
          has_video?: boolean
          lang?: string | null
          posted_at?: string
          referenced_type?: string | null
          text?: string | null
          tweet_id?: number
          video_duration_ms?: number | null
        }
        Relationships: []
      }
      feed_view_walks: {
        Row: {
          complete: boolean
          finished_at: string
          id: number
          large_posts: number
          pages: number
          rate_remaining: number | null
          small_posts: number
          started_at: string
          stop_reason: string | null
          xl_posts: number
        }
        Insert: {
          complete: boolean
          finished_at: string
          id?: never
          large_posts: number
          pages: number
          rate_remaining?: number | null
          small_posts: number
          started_at: string
          stop_reason?: string | null
          xl_posts: number
        }
        Update: {
          complete?: boolean
          finished_at?: string
          id?: never
          large_posts?: number
          pages?: number
          rate_remaining?: number | null
          small_posts?: number
          started_at?: string
          stop_reason?: string | null
          xl_posts?: number
        }
        Relationships: []
      }
      misinfo_monitoring_sightings: {
        Row: {
          author_name: string | null
          evaluated_at: string | null
          feed_size: string
          first_seen_at: string
          id: number
          impression_count: number | null
          needs_note: boolean | null
          processed_at: string | null
          processed_run_id: string | null
          selection_reason: string | null
          topic_id: string
          tweet_id: string
        }
        Insert: {
          author_name?: string | null
          evaluated_at?: string | null
          feed_size: string
          first_seen_at?: string
          id?: never
          impression_count?: number | null
          needs_note?: boolean | null
          processed_at?: string | null
          processed_run_id?: string | null
          selection_reason?: string | null
          topic_id: string
          tweet_id: string
        }
        Update: {
          author_name?: string | null
          evaluated_at?: string | null
          feed_size?: string
          first_seen_at?: string
          id?: never
          impression_count?: number | null
          needs_note?: boolean | null
          processed_at?: string | null
          processed_run_id?: string | null
          selection_reason?: string | null
          topic_id?: string
          tweet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "misinfo_monitoring_sightings_processed_run_id_fkey"
            columns: ["processed_run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      note_rating_tag_counts: {
        Row: {
          count: number
          id: string
          last_updated_at: string
          model_name: string
          note_id: string
          rater_bucket: string
          tag_name: string
        }
        Insert: {
          count: number
          id?: string
          last_updated_at?: string
          model_name: string
          note_id: string
          rater_bucket: string
          tag_name: string
        }
        Update: {
          count?: number
          id?: string
          last_updated_at?: string
          model_name?: string
          note_id?: string
          rater_bucket?: string
          tag_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_rating_tag_counts_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
        ]
      }
      note_ratings_from_public_dump: {
        Row: {
          dump_date: string
          helpful_count: number
          helpful_tag_counts: Json
          last_synced_at: string
          not_helpful_count: number
          not_helpful_tag_counts: Json
          note_id: string
          somewhat_helpful_count: number
        }
        Insert: {
          dump_date: string
          helpful_count?: number
          helpful_tag_counts?: Json
          last_synced_at?: string
          not_helpful_count?: number
          not_helpful_tag_counts?: Json
          note_id: string
          somewhat_helpful_count?: number
        }
        Update: {
          dump_date?: string
          helpful_count?: number
          helpful_tag_counts?: Json
          last_synced_at?: string
          not_helpful_count?: number
          not_helpful_tag_counts?: Json
          note_id?: string
          somewhat_helpful_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "note_ratings_from_public_dump_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
        ]
      }
      notes: {
        Row: {
          cn_status: string | null
          data_tier: string | null
          first_seen_at: string
          first_snapshot_at: string | null
          helpful_count: number | null
          id: string
          last_reconciled_at: string | null
          not_helpful_count: number | null
          note_id: string
          note_text: string | null
          notewriter_id: string | null
          rating_count: number | null
          scrape_misses: number
          somewhat_helpful_count: number
          source_url: string | null
          submitted_at: string | null
          tweet_id: string
          view_count: number | null
          x_account: string
        }
        Insert: {
          cn_status?: string | null
          data_tier?: string | null
          first_seen_at?: string
          first_snapshot_at?: string | null
          helpful_count?: number | null
          id?: string
          last_reconciled_at?: string | null
          not_helpful_count?: number | null
          note_id: string
          note_text?: string | null
          notewriter_id?: string | null
          rating_count?: number | null
          scrape_misses?: number
          somewhat_helpful_count?: number
          source_url?: string | null
          submitted_at?: string | null
          tweet_id: string
          view_count?: number | null
          x_account?: string
        }
        Update: {
          cn_status?: string | null
          data_tier?: string | null
          first_seen_at?: string
          first_snapshot_at?: string | null
          helpful_count?: number | null
          id?: string
          last_reconciled_at?: string | null
          not_helpful_count?: number | null
          note_id?: string
          note_text?: string | null
          notewriter_id?: string | null
          rating_count?: number | null
          scrape_misses?: number
          somewhat_helpful_count?: number
          source_url?: string | null
          submitted_at?: string | null
          tweet_id?: string
          view_count?: number | null
          x_account?: string
        }
        Relationships: []
      }
      notewriters: {
        Row: {
          created_at: string | null
          credentials_ref: string | null
          display_name: string | null
          handle: string
          id: string
          is_active: boolean | null
        }
        Insert: {
          created_at?: string | null
          credentials_ref?: string | null
          display_name?: string | null
          handle: string
          id?: string
          is_active?: boolean | null
        }
        Update: {
          created_at?: string | null
          credentials_ref?: string | null
          display_name?: string | null
          handle?: string
          id?: string
          is_active?: boolean | null
        }
        Relationships: []
      }
      page_reads: {
        Row: {
          chars: number | null
          duration_ms: number
          id: string
          input: string
          kind: string
          outcome: string
          read_at: string
          reason: string | null
          service: string
          steps: Json
          via: string | null
        }
        Insert: {
          chars?: number | null
          duration_ms: number
          id: string
          input: string
          kind: string
          outcome: string
          read_at: string
          reason?: string | null
          service: string
          steps: Json
          via?: string | null
        }
        Update: {
          chars?: number | null
          duration_ms?: number
          id?: string
          input?: string
          kind?: string
          outcome?: string
          read_at?: string
          reason?: string | null
          service?: string
          steps?: Json
          via?: string | null
        }
        Relationships: []
      }
      pangram_monitoring_sightings: {
        Row: {
          author_name: string | null
          checked_at: string
          feed_size: string | null
          fraction_ai: number | null
          impression_count: number | null
          is_ai: boolean
          prediction_short: string
          processed_run_id: string | null
          tweet_id: string
        }
        Insert: {
          author_name?: string | null
          checked_at?: string
          feed_size?: string | null
          fraction_ai?: number | null
          impression_count?: number | null
          is_ai: boolean
          prediction_short: string
          processed_run_id?: string | null
          tweet_id: string
        }
        Update: {
          author_name?: string | null
          checked_at?: string
          feed_size?: string | null
          fraction_ai?: number | null
          impression_count?: number | null
          is_ai?: boolean
          prediction_short?: string
          processed_run_id?: string | null
          tweet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pangram_monitoring_sightings_processed_run_id_fkey"
            columns: ["processed_run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_runs: {
        Row: {
          ab_test_picks: Json | null
          bot_config: Json | null
          bot_name: string | null
          check_reasoning: string | null
          commit_sha: string | null
          cost: number | null
          created_at: string
          error_message: string | null
          final_stage: string | null
          id: string
          logs: Json | null
          note_id: string | null
          note_status: string | null
          note_text: string | null
          outcome: string
          outcome_reason: string | null
          search_results: string | null
          source_url: string | null
          tweet_id: string
          warnings: string[] | null
          x_account: string
        }
        Insert: {
          ab_test_picks?: Json | null
          bot_config?: Json | null
          bot_name?: string | null
          check_reasoning?: string | null
          commit_sha?: string | null
          cost?: number | null
          created_at?: string
          error_message?: string | null
          final_stage?: string | null
          id?: string
          logs?: Json | null
          note_id?: string | null
          note_status?: string | null
          note_text?: string | null
          outcome: string
          outcome_reason?: string | null
          search_results?: string | null
          source_url?: string | null
          tweet_id: string
          warnings?: string[] | null
          x_account?: string
        }
        Update: {
          ab_test_picks?: Json | null
          bot_config?: Json | null
          bot_name?: string | null
          check_reasoning?: string | null
          commit_sha?: string | null
          cost?: number | null
          created_at?: string
          error_message?: string | null
          final_stage?: string | null
          id?: string
          logs?: Json | null
          note_id?: string | null
          note_status?: string | null
          note_text?: string | null
          outcome?: string
          outcome_reason?: string | null
          search_results?: string | null
          source_url?: string | null
          tweet_id?: string
          warnings?: string[] | null
          x_account?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_runs_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
        ]
      }
      pipeline_scores: {
        Row: {
          created_at: string
          id: string
          pipeline_run_id: string
          score_label: string | null
          score_metadata: Json | null
          score_type: string
          score_value: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          pipeline_run_id: string
          score_label?: string | null
          score_metadata?: Json | null
          score_type: string
          score_value?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          pipeline_run_id?: string
          score_label?: string | null
          score_metadata?: Json | null
          score_type?: string
          score_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_scores_pipeline_run_id_fkey"
            columns: ["pipeline_run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_state: {
        Row: {
          key: string
          updated_at: string | null
          value: string
        }
        Insert: {
          key: string
          updated_at?: string | null
          value: string
        }
        Update: {
          key?: string
          updated_at?: string | null
          value?: string
        }
        Relationships: []
      }
      public_data_snapshots: {
        Row: {
          core_note_factor1: number | null
          core_note_intercept: number | null
          created_at: string
          created_at_millis: number | null
          current_status: string | null
          id: string
          is_ours: boolean
          note_id: string
          note_text: string | null
          snapshot_date: string
          tweet_id: string
        }
        Insert: {
          core_note_factor1?: number | null
          core_note_intercept?: number | null
          created_at?: string
          created_at_millis?: number | null
          current_status?: string | null
          id?: string
          is_ours?: boolean
          note_id: string
          note_text?: string | null
          snapshot_date: string
          tweet_id: string
        }
        Update: {
          core_note_factor1?: number | null
          core_note_intercept?: number | null
          created_at?: string
          created_at_millis?: number | null
          current_status?: string | null
          id?: string
          is_ours?: boolean
          note_id?: string
          note_text?: string | null
          snapshot_date?: string
          tweet_id?: string
        }
        Relationships: []
      }
      ranking_decisions: {
        Row: {
          bar: number | null
          bar_state: string | null
          cap: number | null
          cap_source: string | null
          decided_at: string
          decision: string
          eval_score: number | null
          flags: number | null
          id: number
          pipeline_run_id: string | null
          policy: string
          remaining: number | null
          scorer: string
          scores: Json
          submit_score: number
          tweet_id: string | null
          used_24h: number | null
        }
        Insert: {
          bar?: number | null
          bar_state?: string | null
          cap?: number | null
          cap_source?: string | null
          decided_at?: string
          decision: string
          eval_score?: number | null
          flags?: number | null
          id?: number
          pipeline_run_id?: string | null
          policy: string
          remaining?: number | null
          scorer: string
          scores: Json
          submit_score: number
          tweet_id?: string | null
          used_24h?: number | null
        }
        Update: {
          bar?: number | null
          bar_state?: string | null
          cap?: number | null
          cap_source?: string | null
          decided_at?: string
          decision?: string
          eval_score?: number | null
          flags?: number | null
          id?: number
          pipeline_run_id?: string | null
          policy?: string
          remaining?: number | null
          scorer?: string
          scores?: Json
          submit_score?: number
          tweet_id?: string | null
          used_24h?: number | null
        }
        Relationships: []
      }
      review_dashboard_annotations: {
        Row: {
          comment: string | null
          failure_modes: string[]
          high_value: boolean
          id: string
          seen: boolean
          source: string
          target_id: string
          updated_at: string
        }
        Insert: {
          comment?: string | null
          failure_modes?: string[]
          high_value?: boolean
          id?: string
          seen?: boolean
          source: string
          target_id: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          failure_modes?: string[]
          high_value?: boolean
          id?: string
          seen?: boolean
          source?: string
          target_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      review_dashboard_failure_modes: {
        Row: {
          created_at: string
          fixed: boolean
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          fixed?: boolean
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          fixed?: boolean
          id?: string
          name?: string
        }
        Relationships: []
      }
      review_dashboard_items: {
        Row: {
          bot_id: string | null
          created_at: string
          evaluation_score: number | null
          failure_reason: string | null
          ground_truth_note: string | null
          id: string
          judge_guidance: string | null
          logs: Json | null
          needs_note: string | null
          note_status: string | null
          note_text: string | null
          original_note_text: string | null
          outcome: string | null
          result: string | null
          source_verification: string | null
          tweet_text: string | null
          upload_id: string
          url: string
        }
        Insert: {
          bot_id?: string | null
          created_at?: string
          evaluation_score?: number | null
          failure_reason?: string | null
          ground_truth_note?: string | null
          id?: string
          judge_guidance?: string | null
          logs?: Json | null
          needs_note?: string | null
          note_status?: string | null
          note_text?: string | null
          original_note_text?: string | null
          outcome?: string | null
          result?: string | null
          source_verification?: string | null
          tweet_text?: string | null
          upload_id: string
          url: string
        }
        Update: {
          bot_id?: string | null
          created_at?: string
          evaluation_score?: number | null
          failure_reason?: string | null
          ground_truth_note?: string | null
          id?: string
          judge_guidance?: string | null
          logs?: Json | null
          needs_note?: string | null
          note_status?: string | null
          note_text?: string | null
          original_note_text?: string | null
          outcome?: string | null
          result?: string | null
          source_verification?: string | null
          tweet_text?: string | null
          upload_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_dashboard_items_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "review_dashboard_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      review_dashboard_uploads: {
        Row: {
          created_at: string
          id: string
          item_count: number
          name: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          item_count?: number
          name: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          item_count?: number
          name?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      scraped_notewriter_snapshots: {
        Row: {
          cn_status: string | null
          excluded: boolean | null
          id: string
          note_id: string
          note_text: string | null
          rater_tags: string[] | null
          scraped_at: string
          shown_on_x: boolean | null
          tweet_handle: string | null
          tweet_id: string | null
          tweet_text: string | null
          tweet_time: string | null
          view_count: number | null
        }
        Insert: {
          cn_status?: string | null
          excluded?: boolean | null
          id?: string
          note_id: string
          note_text?: string | null
          rater_tags?: string[] | null
          scraped_at?: string
          shown_on_x?: boolean | null
          tweet_handle?: string | null
          tweet_id?: string | null
          tweet_text?: string | null
          tweet_time?: string | null
          view_count?: number | null
        }
        Update: {
          cn_status?: string | null
          excluded?: boolean | null
          id?: string
          note_id?: string
          note_text?: string | null
          rater_tags?: string[] | null
          scraped_at?: string
          shown_on_x?: boolean | null
          tweet_handle?: string | null
          tweet_id?: string | null
          tweet_text?: string | null
          tweet_time?: string | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "scraped_notewriter_snapshots_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["note_id"]
          },
        ]
      }
      site_check_runs: {
        Row: {
          cannot_run: number
          failed: number
          id: number
          passed: number
          report: string
          results: Json
          started_at: string
        }
        Insert: {
          cannot_run: number
          failed: number
          id?: never
          passed: number
          report: string
          results: Json
          started_at: string
        }
        Update: {
          cannot_run?: number
          failed?: number
          id?: never
          passed?: number
          report?: string
          results?: Json
          started_at?: string
        }
        Relationships: []
      }
      trending_posts: {
        Row: {
          post_id: string
          posted_at: string
          topic: string
        }
        Insert: {
          post_id: string
          posted_at?: string
          topic: string
        }
        Update: {
          post_id?: string
          posted_at?: string
          topic?: string
        }
        Relationships: []
      }
      tweets: {
        Row: {
          author_description: string | null
          author_followers: number | null
          author_handle: string | null
          author_id: string | null
          author_name: string | null
          author_tweet_count: number | null
          bookmarks: number | null
          first_seen_at: string
          has_photo: boolean | null
          has_video: boolean | null
          impressions: number | null
          last_updated_at: string
          likes: number | null
          media: Json | null
          media_count: number | null
          posted_at: string | null
          quotes: number | null
          raw_tweet: Json | null
          referenced_tweet_data: Json | null
          referenced_tweets: Json | null
          replies: number | null
          retweets: number | null
          text: string | null
          tweet_id: string
          video_duration_ms: number | null
        }
        Insert: {
          author_description?: string | null
          author_followers?: number | null
          author_handle?: string | null
          author_id?: string | null
          author_name?: string | null
          author_tweet_count?: number | null
          bookmarks?: number | null
          first_seen_at?: string
          has_photo?: boolean | null
          has_video?: boolean | null
          impressions?: number | null
          last_updated_at?: string
          likes?: number | null
          media?: Json | null
          media_count?: number | null
          posted_at?: string | null
          quotes?: number | null
          raw_tweet?: Json | null
          referenced_tweet_data?: Json | null
          referenced_tweets?: Json | null
          replies?: number | null
          retweets?: number | null
          text?: string | null
          tweet_id: string
          video_duration_ms?: number | null
        }
        Update: {
          author_description?: string | null
          author_followers?: number | null
          author_handle?: string | null
          author_id?: string | null
          author_name?: string | null
          author_tweet_count?: number | null
          bookmarks?: number | null
          first_seen_at?: string
          has_photo?: boolean | null
          has_video?: boolean | null
          impressions?: number | null
          last_updated_at?: string
          likes?: number | null
          media?: Json | null
          media_count?: number | null
          posted_at?: string | null
          quotes?: number | null
          raw_tweet?: Json | null
          referenced_tweet_data?: Json | null
          referenced_tweets?: Json | null
          replies?: number | null
          retweets?: number | null
          text?: string | null
          tweet_id?: string
          video_duration_ms?: number | null
        }
        Relationships: []
      }
      writing_limit_probe_readings: {
        Row: {
          binding: string
          branch: string
          dn_30: number
          hours_since_last_403: number | null
          hr_100: number
          hr_14d: number
          hr_l: number
          hr_r: number
          id: number
          last_403_at: string | null
          last_403_value: number | null
          measured_at: string
          nh_10: number
          nh_5: number
          notes_total: number
          predicted_limit: number
          status_counts: Json
          stored_limit: number | null
          submitted_24h: number | null
          volume_term: number
          wl_l: number | null
        }
        Insert: {
          binding: string
          branch: string
          dn_30: number
          hours_since_last_403?: number | null
          hr_100: number
          hr_14d: number
          hr_l: number
          hr_r: number
          id?: number
          last_403_at?: string | null
          last_403_value?: number | null
          measured_at?: string
          nh_10: number
          nh_5: number
          notes_total: number
          predicted_limit: number
          status_counts: Json
          stored_limit?: number | null
          submitted_24h?: number | null
          volume_term: number
          wl_l?: number | null
        }
        Update: {
          binding?: string
          branch?: string
          dn_30?: number
          hours_since_last_403?: number | null
          hr_100?: number
          hr_14d?: number
          hr_l?: number
          hr_r?: number
          id?: number
          last_403_at?: string | null
          last_403_value?: number | null
          measured_at?: string
          nh_10?: number
          nh_5?: number
          notes_total?: number
          predicted_limit?: number
          status_counts?: Json
          stored_limit?: number | null
          submitted_24h?: number | null
          volume_term?: number
          wl_l?: number | null
        }
        Relationships: []
      }
      x_ab_tests: {
        Row: {
          control_variant: string
          fill_variant: string | null
          position: number | null
          test: string
          updated_at: string
          variants: string[]
        }
        Insert: {
          control_variant: string
          fill_variant?: string | null
          position?: number | null
          test: string
          updated_at?: string
          variants: string[]
        }
        Update: {
          control_variant?: string
          fill_variant?: string | null
          position?: number | null
          test?: string
          updated_at?: string
          variants?: string[]
        }
        Relationships: []
      }
      x_tweet_reservations: {
        Row: {
          deadline: string
          ended_at: string | null
          id: string
          notewriter_id: string
          outcome: string | null
          reason: string | null
          run_id: string
          started_at: string
        }
        Insert: {
          deadline: string
          ended_at?: string | null
          id?: string
          notewriter_id: string
          outcome?: string | null
          reason?: string | null
          run_id: string
          started_at?: string
        }
        Update: {
          deadline?: string
          ended_at?: string | null
          id?: string
          notewriter_id?: string
          outcome?: string | null
          reason?: string | null
          run_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "x_tweet_reservations_notewriter_id_fkey"
            columns: ["notewriter_id"]
            isOneToOne: false
            referencedRelation: "everything_notewriters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "x_tweet_reservations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "pipeline_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      x_watch_feed_views: {
        Row: {
          feed_rank: number
          impressions: number | null
          observed_at: string
          read_kind: string
          tweet_id: number
          views_to_come: number | null
          walked_at: string
          x_account: string
        }
        Insert: {
          feed_rank: number
          impressions?: number | null
          observed_at: string
          read_kind?: string
          tweet_id: number
          views_to_come?: number | null
          walked_at: string
          x_account: string
        }
        Update: {
          feed_rank?: number
          impressions?: number | null
          observed_at?: string
          read_kind?: string
          tweet_id?: number
          views_to_come?: number | null
          walked_at?: string
          x_account?: string
        }
        Relationships: []
      }
    }
    Views: {
      everything_creator_visits: {
        Row: {
          feed_url: string | null
          people: number | null
          posts: number | null
          visitors_per_post: number | null
        }
        Relationships: []
      }
      everything_follow_requests: {
        Row: {
          created_at: string | null
          feed_type: string | null
          feed_url: string | null
          id: string | null
          status: string | null
          title: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          feed_type?: never
          feed_url?: string | null
          id?: string | null
          status?: never
          title?: string | null
          user_id?: never
        }
        Update: {
          created_at?: string | null
          feed_type?: never
          feed_url?: string | null
          id?: string | null
          status?: never
          title?: string | null
          user_id?: never
        }
        Relationships: []
      }
      everything_followed_feeds: {
        Row: {
          feed_url: string | null
        }
        Insert: {
          feed_url?: string | null
        }
        Update: {
          feed_url?: string | null
        }
        Relationships: []
      }
      everything_notewriter_health: {
        Row: {
          disabled_at: string | null
          done_7d: number | null
          every_minutes: number | null
          expired_7d: number | null
          failed_7d: number | null
          id: string | null
          last_failure: string | null
          last_failure_at: string | null
          last_seen_at: string | null
          lease_minutes: number | null
          max_open: number | null
          name: string | null
          notes_7d: number | null
          notes_per_day: number | null
          notes_total: number | null
          open_reservations: number | null
          outside: boolean | null
          owner: string | null
          skipped_7d: number | null
          takes_reader_requests: boolean | null
        }
        Relationships: []
      }
      review_dashboard_base_m: {
        Row: {
          ab_test_picks: Json | null
          bot_name: string | null
          failure_type: string | null
          id: string | null
          is_draft: boolean | null
          item_date: string | null
          item_kind: string | null
          outcome: string | null
          outcome_reason: string | null
          pipeline_run_id: string | null
          source_id: string | null
          topic: string | null
          tweet_id: string | null
        }
        Relationships: []
      }
      review_dashboard_items_v: {
        Row: {
          ab_test_picks: Json | null
          ann_id: string | null
          ann_updated_at: string | null
          bot_name: string | null
          comment: string | null
          failure_modes: string[] | null
          failure_type: string | null
          high_value: boolean | null
          id: string | null
          is_draft: boolean | null
          item_date: string | null
          item_kind: string | null
          outcome: string | null
          outcome_reason: string | null
          pipeline_run_id: string | null
          seen: boolean | null
          source_id: string | null
          topic: string | null
          tweet_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      everything_asked_passages: { Args: { p_item: string }; Returns: Json }
      everything_beta_continued_fraction: {
        Args: { a: number; b: number; x: number }
        Returns: number
      }
      everything_claude_actor: { Args: { p_actor: string }; Returns: string }
      everything_claude_costs_since: {
        Args: { p_notewriter: string; p_since: string }
        Returns: {
          api_cost_usd: number
          runs: number
          tags: string[]
        }[]
      }
      everything_claude_delete_note: {
        Args: { p_actor?: string; p_draft: string }
        Returns: undefined
      }
      everything_claude_draft_views: {
        Args: {
          d: Database["public"]["Tables"]["everything_claude_drafts"]["Row"]
          p_views: Database["public"]["CompositeTypes"]["everything_item_views"]
        }
        Returns: number
      }
      everything_claude_message: {
        Args: { p_actor?: string; p_draft: string; p_text: string }
        Returns: undefined
      }
      everything_claude_propose: {
        Args: {
          p_actor?: string
          p_draft: string
          p_note: string
          p_reason: string
          p_sources: Json
        }
        Returns: undefined
      }
      everything_claude_publish: {
        Args: {
          p_actor: string
          p_author?: string
          p_draft: string
          p_posted_as: string
        }
        Returns: string
      }
      everything_claude_remove_note: {
        Args: { p_note: string }
        Returns: undefined
      }
      everything_claude_rewrite: {
        Args: {
          p_actor?: string
          p_context_paragraph?: string
          p_draft: string
          p_note: string
          p_passage?: string
          p_posted_as?: string
          p_reason: string
          p_sources?: Json
          p_video_timing?: Json
        }
        Returns: string
      }
      everything_claude_set_few_shot: {
        Args: { p_draft: string; p_on: boolean }
        Returns: undefined
      }
      everything_claude_set_review_note: {
        Args: { p_draft: string; p_text: string }
        Returns: undefined
      }
      everything_claude_settle_verdict: {
        Args: { p_note: string }
        Returns: undefined
      }
      everything_claude_skip: {
        Args: { p_actor?: string; p_draft: string; p_skip: boolean }
        Returns: undefined
      }
      everything_claude_withdraw: {
        Args: { p_actor?: string; p_draft: string; p_reason: string }
        Returns: undefined
      }
      everything_click_counts: { Args: { p_since: string }; Returns: Json }
      everything_context_paragraph: {
        Args: { p_passage: string; p_text: string }
        Returns: string
      }
      everything_corrections_page: {
        Args: {
          p_after_at?: string
          p_after_note_id?: string
          p_limit?: number
        }
        Returns: {
          corrected_at: string
          evidence_url: string
          note_id: string
        }[]
      }
      everything_cost_since: { Args: { since: string }; Returns: number }
      everything_create_minisite: {
        Args: {
          job_id: string
          new_description: string
          new_features: string[]
          new_slug: string
          new_title: string
        }
        Returns: string
      }
      everything_creator_project: {
        Args: { creator_feed_url: string }
        Returns: string
      }
      everything_creator_ranking: {
        Args: {
          average_posts: number
          last_posts: number
          min_posts: number
          min_score: number
          unread_posts: number
        }
        Returns: {
          average_readers_per_post: number
          delay_posts: number
          extension_voters: number
          feed_url: string
          median_delay_hours: number
          people: number
          priority_until: string
          project_name: string
          project_slug: string
          score_posts: number
          visitors_per_post: number
          vote_posts: number
          vote_visitors: number
        }[]
      }
      everything_creator_ranking_page: {
        Args: {
          average_posts: number
          last_posts: number
          min_posts: number
          min_score: number
          p_after_feed_url?: string
          p_limit?: number
          unread_posts: number
        }
        Returns: {
          average_readers_per_post: number
          delay_posts: number
          extension_voters: number
          feed_url: string
          median_delay_hours: number
          people: number
          priority_until: string
          project_name: string
          project_slug: string
          score_posts: number
          visitors_per_post: number
          vote_posts: number
          vote_visitors: number
          walk_score: number
        }[]
      }
      everything_creator_visit_score: {
        Args: { creator_key: string; last_posts: number }
        Returns: {
          people: number
          posts: number
          visitors_per_post: number
        }[]
      }
      everything_creator_visit_scores: {
        Args: { last_posts: number }
        Returns: {
          feed_url: string
          people: number
          posts: number
          visitors_per_post: number
        }[]
      }
      everything_curation_page: {
        Args: {
          p_after_key?: number
          p_after_note_id?: string
          p_limit?: number
          p_not_posted_only?: boolean
          p_project_slug?: string
          p_section: string
          p_unvoted_only?: boolean
          p_voted_before?: string
        }
        Returns: {
          comment: string
          note_id: string
          position: number
          posted_at: string
          removed_at: string
          removed_reason: string
          sort_key: number
        }[]
      }
      everything_curation_summary: {
        Args: { p_section: string }
        Returns: Json
      }
      everything_daily_activity: {
        Args: { window_days?: number }
        Returns: {
          day: string
          event: string
          events: number
          platform: string
        }[]
      }
      everything_demand_report: {
        Args: never
        Returns: {
          checked: number
          kind: string
          queued_24h: number
          settled: number
          with_notes: number
        }[]
      }
      everything_demanded_pages: {
        Args: {
          p_limit?: number
          p_text_readers: number
          p_youtube_readers: number
        }
        Returns: {
          feed_url: string
          kind: string
          page_url: string
          readers: number
        }[]
      }
      everything_dispatch_feed_run_if_due: { Args: never; Returns: boolean }
      everything_donation_series: {
        Args: never
        Returns: {
          charity: string
          day: string
          outstanding: number
          paid: number
          team_vote: boolean
        }[]
      }
      everything_drafts_to_judge: {
        Args: { p_days?: number }
        Returns: {
          draft_id: string
        }[]
      }
      everything_extend_priority: {
        Args: { granted: string; target_feed_url: string }
        Returns: boolean
      }
      everything_fail_reservation: {
        Args: {
          p_outcome: string
          p_reason: string
          r: Database["public"]["Tables"]["everything_reservations"]["Row"]
        }
        Returns: Json
      }
      everything_feed_pacing: {
        Args: {
          fallback_hours: number
          min_posts: number
          not_before: string
          window_hours: number
        }
        Returns: {
          db_now: string
          last_feed_started_at: string
          mean_post_cost_usd: number
          sample_hours: number
          sample_posts: number
          spent_today_usd: number
        }[]
      }
      everything_feed_slug: { Args: { feed_url: string }; Returns: string }
      everything_feed_stream: {
        Args: {
          p_after: Json
          p_band: string
          p_key: string
          p_limit: number
          p_scope: Database["public"]["CompositeTypes"]["everything_feed_scope"]
          p_views: Database["public"]["CompositeTypes"]["everything_item_views"]
        }
        Returns: {
          content: number[]
          id: string
          item_id: string
          key: number[]
          views: number
        }[]
      }
      everything_finish_reservation: {
        Args: {
          p_skip_reason: string
          p_summary: Json
          r: Database["public"]["Tables"]["everything_reservations"]["Row"]
        }
        Returns: Json
      }
      everything_flag_item: {
        Args: { p_item: string; p_reason: string }
        Returns: number
      }
      everything_flagged_request_reason: { Args: never; Returns: string }
      everything_funnel: {
        Args: { window_days?: number }
        Returns: {
          platform: string
          stage: string
          users: number
        }[]
      }
      everything_incomplete_beta: {
        Args: { a: number; b: number; x: number }
        Returns: number
      }
      everything_is_admin: { Args: never; Returns: boolean }
      everything_item_is_prepared: {
        Args: { i: Database["public"]["Tables"]["everything_items"]["Row"] }
        Returns: boolean
      }
      everything_item_note_viewers: {
        Args: never
        Returns: {
          item_id: string
          viewers: number
        }[]
      }
      everything_item_reservation_counts: {
        Args: { p_item: string; p_since: string }
        Returns: Record<string, unknown>
      }
      everything_item_views: {
        Args: never
        Returns: Database["public"]["CompositeTypes"]["everything_item_views"]
        SetofOptions: {
          from: "*"
          to: "everything_item_views"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      everything_join_safari_waitlist: {
        Args: { p_email: string }
        Returns: undefined
      }
      everything_judge_quote_change: {
        Args: {
          p_claim_id: string
          p_now_reads: string
          p_reasoning: string
          p_verdict: string
        }
        Returns: undefined
      }
      everything_leaderboard: {
        Args: never
        Returns: {
          name: string
          rating_count: number
        }[]
      }
      everything_list_days: { Args: never; Returns: number }
      everything_list_key: {
        Args: {
          i: Database["public"]["Tables"]["everything_items"]["Row"]
          p_team: boolean
        }
        Returns: Json
      }
      everything_list_page: {
        Args: {
          p_after: Json
          p_limit: number
          p_max_others: number
          p_notewriter: string
          p_team: boolean
          p_tier: string
          p_url: string
        }
        Returns: {
          caption_cues: Json | null
          checked_scope: string | null
          created_at: string
          demanded_at: string | null
          error: string | null
          first_checked_at: string | null
          flagged_at: string | null
          flagged_reason: string | null
          full_text: string | null
          id: string
          list_all_count: number
          list_date: string | null
          list_open: boolean
          list_rank: number
          list_readers: number
          list_requested: boolean
          list_team_count: number
          priority: number
          processed_at: string | null
          progress: Json | null
          project_id: string | null
          published_at: string | null
          published_time: string | null
          queued_at: string | null
          request_steer: string | null
          requested_since: string | null
          retries: number
          skip_reason: string | null
          source: string
          started_at: string | null
          status: string
          title: string | null
          url: string
        }[]
        SetofOptions: {
          from: "*"
          to: "everything_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      everything_log_gamma: { Args: { x: number }; Returns: number }
      everything_metric_series: {
        Args: { granularity?: string }
        Returns: {
          active_devices: number
          bucket: string
          installs: number
          installs_by_browser: Json
          note_viewers: Json
          notes_seen: number
          notes_written: number
          voters: Json
          votes: number
          writers: Json
        }[]
      }
      everything_move_to_leaderboard: {
        Args: { p_note_id: string; p_position: number }
        Returns: undefined
      }
      everything_note_feed_fields: {
        Args: { n: Database["public"]["Tables"]["everything_notes"]["Row"] }
        Returns: {
          author_id: string | null
          author_name: string | null
          claim_id: string | null
          created_at: string
          feed_band: string | null
          feed_best_key: number[] | null
          feed_content_key: number[] | null
          feed_helpful_key: number[] | null
          feed_item_id: string | null
          feed_needs_key: number[] | null
          feed_project_id: string | null
          feed_recent_key: number[] | null
          feed_votes: number | null
          helpful_count: number
          id: string
          improved_from_note_id: string | null
          not_helpful_count: number
          note: string
          notewriter_id: string | null
          p_helpful: number | null
          p_helpful_after_helpful: number | null
          somewhat_helpful_count: number
          status: string
          x_note_id: string | null
        }
        SetofOptions: {
          from: "everything_notes"
          to: "everything_notes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      everything_note_feed_page: {
        Args: {
          p_after?: Json
          p_item_id?: string
          p_limit?: number
          p_min_helpful?: number
          p_min_not_helpful?: number
          p_min_views?: number
          p_min_votes?: number
          p_order?: string
          p_project_id?: string
          p_unvoted_only?: boolean
          p_voted_before?: string
        }
        Returns: Json
      }
      everything_note_feed_summary: {
        Args: {
          p_item_id?: string
          p_min_helpful?: number
          p_min_not_helpful?: number
          p_min_views?: number
          p_min_votes?: number
          p_project_id?: string
          p_since?: string[]
          p_unvoted_only?: boolean
          p_voted_before?: string
        }
        Returns: Json
      }
      everything_note_status: { Args: { p_helpful: number }; Returns: string }
      everything_notewriter_from_key: {
        Args: never
        Returns: {
          contact: string | null
          cooldown_until: string | null
          created_at: string
          disabled_at: string | null
          disabled_reason: string | null
          every_minutes: number | null
          failures_in_a_row: number
          id: string
          last_seen_at: string | null
          lease_minutes: number
          max_open: number | null
          name: string
          notes_per_day: number | null
          outside: boolean
          owner: string
          silence_warned_for: string | null
          takes_reader_requests: boolean
        }
        SetofOptions: {
          from: "*"
          to: "everything_notewriters"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      everything_notewriter_last_failures: {
        Args: { p_notewriter: string }
        Returns: Json
      }
      everything_notewriter_new_key: {
        Args: { p_notewriter: string }
        Returns: string
      }
      everything_notewriters_overview: {
        Args: never
        Returns: {
          disabled_at: string
          done_7d: number
          every_minutes: number
          expired_7d: number
          failed_7d: number
          id: string
          last_failure: string
          last_failure_at: string
          last_seen_at: string
          lease_minutes: number
          max_open: number
          name: string
          notes_7d: number
          notes_per_day: number
          notes_total: number
          open_reservations: number
          outside: boolean
          owner: string
          skipped_7d: number
          takes_reader_requests: boolean
        }[]
      }
      everything_open_reservation: {
        Args: { p_notewriter: string; p_reservation: string }
        Returns: {
          deadline: string
          ended_at: string | null
          id: string
          item_id: string
          notewriter_id: string
          outcome: string | null
          place: number
          reason: string | null
          requested: boolean
          started_at: string
          summary: Json | null
        }
        SetofOptions: {
          from: "*"
          to: "everything_reservations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      everything_page_checkable: {
        Args: { page_url: string }
        Returns: boolean
      }
      everything_passages_overlap: {
        Args: { a: string; b: string }
        Returns: boolean
      }
      everything_pipeline_daily: {
        Args: never
        Returns: {
          ai_note_tallies: Json
          claims_checked: number
          claims_extracted: number
          day: string
          items_processed: number
        }[]
      }
      everything_post_for_notewriter: {
        Args: { i: Database["public"]["Tables"]["everything_items"]["Row"] }
        Returns: Json
      }
      everything_post_note: {
        Args: { p_item: string; p_note: Json; p_notewriter: string }
        Returns: Json
      }
      everything_priority_rank: { Args: never; Returns: number }
      everything_probability_helpful: {
        Args: { helpful: number; not_helpful: number; somewhat_helpful: number }
        Returns: number
      }
      everything_project_items_page: {
        Args: {
          p_before_date?: string
          p_before_id?: string
          p_limit?: number
          p_project_id: string
        }
        Returns: {
          created_at: string
          id: string
          note_count: number
          project_id: string
          published_at: string
          title: string
          url: string
        }[]
      }
      everything_projects_by_votes: {
        Args: never
        Returns: {
          avatar_url: string
          feed_url: string
          id: string
          name: string
          note_count: number
          slug: string
          vote_score: number
        }[]
      }
      everything_projects_page: {
        Args: {
          p_after_id?: string
          p_after_name?: string
          p_after_score?: number
          p_limit?: number
          p_order?: string
        }
        Returns: {
          avatar_url: string
          feed_url: string
          id: string
          name: string
          note_count: number
          slug: string
          vote_score: number
        }[]
      }
      everything_quote_check_candidates: {
        Args: never
        Returns: {
          claim_id: string
          context_quote: string
          item_id: string
          url: string
        }[]
      }
      everything_reader_cost_since: { Args: { since: string }; Returns: number }
      everything_reader_weight: { Args: never; Returns: number }
      everything_recent_page_readers: {
        Args: never
        Returns: {
          page_url: string
          readers: number
        }[]
      }
      everything_recent_posts: {
        Args: {
          last_posts: number
          p_after_id?: string
          p_after_processed_at?: string
          p_limit?: number
        }
        Returns: {
          author_visitors_per_post: number
          checked_scope: string
          id: string
          notes: number
          processed_at: string
          project: string
          published_at: string
          readers: number
          title: string
          url: string
          visits: number
        }[]
      }
      everything_request_status: {
        Args: { token: string }
        Returns: {
          item_id: string
          status: string
          status_reason: string
        }[]
      }
      everything_request_x_post: {
        Args: { p_note: string; p_reply?: string; p_text: string }
        Returns: string
      }
      everything_reservation_counts: {
        Args: {
          r: Database["public"]["Tables"]["everything_reservations"]["Row"]
        }
        Returns: boolean
      }
      everything_reserve: {
        Args: {
          p_at_most: number
          p_item: string
          w: Database["public"]["Tables"]["everything_notewriters"]["Row"]
        }
        Returns: Json
      }
      everything_return_to_recommendations: {
        Args: { p_note_id: string }
        Returns: undefined
      }
      everything_review_drafts: {
        Args: { p_ids: string[] }
        Returns: Database["public"]["CompositeTypes"]["everything_review_draft"][]
        SetofOptions: {
          from: "*"
          to: "everything_review_draft"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      everything_review_entries: {
        Args: { p_ids?: string[] }
        Returns: {
          claim: string
          context_paragraph: string
          created_at: string
          draft_id: string
          id: string
          item_id: string
          kind: string
          note: string
          note_id: string
          outcome: string
          passage: string
          posted_as: string
          proposed_note: string
          proposed_sources: Json
          reasoning: string
          review_note: string
          review_note_at: string
          review_note_by: string
          reviewed_at: string
          reviewed_by: string
          source: string
          sources: Json
          status: string
          verdict: string
        }[]
      }
      everything_review_facets: {
        Args: { p_facets: Json; p_request: Json }
        Returns: {
          drafts: number
          field: string
          label: string
          value: string
        }[]
      }
      everything_review_field_rows: {
        Args: {
          p_ids?: string[]
          p_reviewer: string
          p_views: Database["public"]["CompositeTypes"]["everything_item_views"]
        }
        Returns: Database["public"]["CompositeTypes"]["everything_review_field_row"][]
        SetofOptions: {
          from: "*"
          to: "everything_review_field_row"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      everything_review_page: {
        Args: {
          p_after_id?: string
          p_after_key?: number[]
          p_limit?: number
          p_request: Json
        }
        Returns: Database["public"]["CompositeTypes"]["everything_review_draft"][]
        SetofOptions: {
          from: "*"
          to: "everything_review_draft"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      everything_review_rows: {
        Args: {
          p_ids: string[]
          p_reviewer: string
          p_views: Database["public"]["CompositeTypes"]["everything_item_views"]
        }
        Returns: Database["public"]["CompositeTypes"]["everything_review_draft"][]
        SetofOptions: {
          from: "*"
          to: "everything_review_draft"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      everything_review_summary: {
        Args: { p_request: Json }
        Returns: {
          matching: number
          newest: string
          reviewer: string
        }[]
      }
      everything_reviewer_of: { Args: { p_user: string }; Returns: string }
      everything_set_feed_alarm: {
        Args: { next_at: string; reason: string }
        Returns: undefined
      }
      everything_set_leaderboard_decline: {
        Args: { p_note: string; p_on: boolean }
        Returns: undefined
      }
      everything_set_x_handle: {
        Args: {
          p_actor?: string
          p_evidence: string
          p_handle: string
          p_project_slug: string
        }
        Returns: undefined
      }
      everything_set_x_mark: {
        Args: {
          p_mark: string
          p_note: string
          p_scheduled_for?: string
          p_typefully_draft_id?: string
        }
        Returns: undefined
      }
      everything_spend_by_hour: {
        Args: { window_days?: number }
        Returns: {
          cost: number
          hour: string
          runs: number
        }[]
      }
      everything_start_minisite_check: {
        Args: { target_minisite: string }
        Returns: undefined
      }
      everything_take_requested_post: {
        Args: { p_notewriter: string }
        Returns: Json
      }
      everything_tweet_id: { Args: { p_url: string }; Returns: string }
      everything_update_recheck_pages: {
        Args: { p_days: number; p_limit?: number; p_readers: number }
        Returns: {
          id: string
          readers: number
          url: string
        }[]
      }
      everything_update_x_post: {
        Args: {
          p_draft_id: string
          p_note: string
          p_published_at?: string
          p_scheduled_for?: string
          p_state: string
          p_tweet_url?: string
        }
        Returns: undefined
      }
      everything_v1_post: { Args: { p_reserved: Json }; Returns: Json }
      everything_v1_take: {
        Args: {
          p_tier: string
          w: Database["public"]["Tables"]["everything_notewriters"]["Row"]
        }
        Returns: Json
      }
      everything_visit_page: { Args: { url: string }; Returns: string }
      everything_x_suggestions: {
        Args: never
        Returns: {
          note_id: string
        }[]
      }
      field_query_condition: {
        Args: { p_filters: Json; p_row: unknown; p_skip_column?: string }
        Returns: string
      }
      field_query_number: {
        Args: { p_column: string; p_row: unknown }
        Returns: string
      }
      field_query_signed: {
        Args: { p_sort: Json; p_value: string }
        Returns: string
      }
      field_query_sort_key: {
        Args: { p_row: unknown; p_sorts: Json }
        Returns: string
      }
      field_query_text: {
        Args: { p_column: string; p_row: unknown }
        Returns: string
      }
      field_query_type: {
        Args: { p_column: string; p_row: unknown }
        Returns: string
      }
      notewriter_ab_compare: {
        Args: { p_since?: string; p_source: string; p_tests: string[] }
        Returns: {
          candidate_runs: number
          cost: number
          cost_squares: number
          failure_modes: Json
          helpful: number
          helpful_ratings: number
          needs_ratings: number
          not_helpful: number
          not_helpful_ratings: number
          picks: Json
          rating_reasons: Json
          reviewed: number
          runs: number
          somewhat_helpful_ratings: number
        }[]
      }
      notewriter_add_note: {
        Args: { p_item: string; p_note: Json; p_notewriter: string }
        Returns: Json
      }
      notewriter_admin_create: {
        Args: {
          p_contact: string
          p_id: string
          p_max_open?: number
          p_name: string
          p_notes_per_day?: number
          p_owner: string
        }
        Returns: string
      }
      notewriter_admin_new_key: {
        Args: { p_notewriter: string }
        Returns: string
      }
      notewriter_admin_switch: {
        Args: { p_notewriter: string; p_on: boolean; p_reason?: string }
        Returns: undefined
      }
      notewriter_api_add_note: {
        Args: { p_note: Json; p_reservation: string }
        Returns: Json
      }
      notewriter_api_fail: {
        Args: { p_reason: string; p_reservation: string }
        Returns: Json
      }
      notewriter_api_finish: {
        Args: {
          p_reservation: string
          p_skip_reason?: string
          p_summary?: Json
        }
        Returns: Json
      }
      notewriter_api_me: { Args: never; Returns: Json }
      notewriter_api_notes: {
        Args: { p_after?: Json; p_limit?: number }
        Returns: Json
      }
      notewriter_api_post: {
        Args: { p_post?: string; p_url?: string }
        Returns: Json
      }
      notewriter_api_posts: {
        Args: {
          p_after?: Json
          p_limit?: number
          p_max_others?: number
          p_others_from?: string
          p_requested_only?: boolean
          p_url?: string
        }
        Returns: Json
      }
      notewriter_api_reserve: {
        Args: { p_at_most?: number; p_post: string }
        Returns: Json
      }
      notewriter_api_x_fail: {
        Args: { p_reason: string; p_reservation: string }
        Returns: Json
      }
      notewriter_api_x_no_note: {
        Args: { p_reason: string; p_reservation: string }
        Returns: Json
      }
      notewriter_api_x_note: {
        Args: { p_note: Json; p_reservation: string }
        Returns: Json
      }
      notewriter_api_x_reserve: { Args: { p_tweet: string }; Returns: Json }
      notewriter_api_x_tweets: { Args: { p_limit?: number }; Returns: Json }
      notewriter_days: {
        Args: { p_request: Json; p_source: string; p_with_runs?: boolean }
        Returns: {
          day: string
          helpful: number
          needs_ratings: number
          not_helpful: number
          runs: number
          submitted_runs: number
        }[]
      }
      notewriter_facets: {
        Args: { p_facets: Json; p_request: Json; p_source: string }
        Returns: {
          field: string
          notes: number
          value: string
        }[]
      }
      notewriter_fail: {
        Args: { p_assignment: string; p_reason: string }
        Returns: Json
      }
      notewriter_feed_posts_wanted: {
        Args: never
        Returns: {
          waiting: number
          wanted: number
        }[]
      }
      notewriter_field_rows: {
        Args: { p_ids?: string[]; p_source: string }
        Returns: Database["public"]["CompositeTypes"]["notewriter_field_row"][]
        SetofOptions: {
          from: "*"
          to: "notewriter_field_row"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      notewriter_finish: {
        Args: { p_assignment: string; p_skip_reason?: string; p_summary?: Json }
        Returns: Json
      }
      notewriter_next_post: { Args: { p_notewriter: string }; Returns: Json }
      notewriter_next_post_or_back_catalogue: {
        Args: { p_notewriter: string }
        Returns: Json
      }
      notewriter_note_ratings: {
        Args: { p_source: string }
        Returns: {
          failure_modes: string[]
          helpful: number
          not_helpful: number
          note_id: string
          reasons: Json
          somewhat_helpful: number
        }[]
      }
      notewriter_reasons: {
        Args: { p_source: string }
        Returns: {
          kind: string
          reason: string
          uses: number
        }[]
      }
      notewriter_runs: {
        Args: { p_source: string }
        Returns: {
          ab_test_picks: Json
          candidate: boolean
          cost: number
          created_at: string
          finished: boolean
          submitted: boolean
        }[]
      }
      notewriter_set_list_ranks: { Args: { p_ranks: Json }; Returns: number }
      notewriter_source: { Args: { p_source: string }; Returns: string }
      notewriter_status: { Args: { p_notewriter: string }; Returns: Json }
      notewriter_subscribe: {
        Args: {
          p_every_minutes: number
          p_notewriter: string
          p_takes_reader_requests?: boolean
        }
        Returns: Json
      }
      notewriter_summary: {
        Args: { p_request: Json; p_source: string }
        Returns: {
          helpful: number
          notes: number
          views: number
        }[]
      }
      notewriter_take_back_overdue: { Args: never; Returns: number }
      notewriter_tests: {
        Args: { p_source: string }
        Returns: {
          control_variant: string
          live: boolean
          recently_varied: boolean
          test: string
          variants: string[]
        }[]
      }
      notewriter_tidy_list: { Args: never; Returns: Record<string, unknown> }
      review_dashboard_counts: { Args: { p_filters?: Json }; Returns: Json }
      review_dashboard_page: {
        Args: {
          p_cursor_date?: string
          p_cursor_id?: string
          p_filters?: Json
          p_page_size?: number
        }
        Returns: Json
      }
      review_dashboard_runs_page: {
        Args: {
          p_cursor_date?: string
          p_cursor_id?: string
          p_filters?: Json
          p_page_size?: number
        }
        Returns: Json
      }
      x_cost_since: { Args: { since: string }; Returns: number }
      x_fill_picks: { Args: never; Returns: Json }
      x_note_cards: {
        Args: { p_ids: string[] }
        Returns: Database["public"]["CompositeTypes"]["x_note_card"][]
        SetofOptions: {
          from: "*"
          to: "x_note_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      x_note_problems: {
        Args: { p_account: string; p_note: string; p_sources: Json }
        Returns: string[]
      }
      x_notewriter_origin_days: {
        Args: never
        Returns: {
          day: string
          helpful_other_ai: number
          helpful_ours: number
          helpful_total: number
        }[]
      }
      x_notewriter_page: {
        Args: {
          p_after_id?: string
          p_after_key?: number[]
          p_limit?: number
          p_request: Json
        }
        Returns: Database["public"]["CompositeTypes"]["x_note_card"][]
        SetofOptions: {
          from: "*"
          to: "x_note_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      x_sync_ab_tests: { Args: { p_tests: Json }; Returns: undefined }
      x_tweet_expire_reservations: { Args: never; Returns: undefined }
      x_tweet_note_ids: { Args: { p_since?: string }; Returns: string[] }
      x_tweet_notes: {
        Args: { p_tweet_ids: string[] }
        Returns: {
          note: string
          note_id: string
          origin: string
          tweet_id: string
          written: string
          x_status: string
        }[]
      }
      x_tweet_return_to_list: {
        Args: { p_reason: string; p_run: string }
        Returns: undefined
      }
      x_watch_best_scores: {
        Args: { p_account: string; p_since: string }
        Returns: { best_scores: number[]; history_from: string | null }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      everything_feed_scope: {
        project_id: string | null
        item_id: string | null
        min_views: number | null
        min_votes: number | null
        min_helpful: number | null
        min_not_helpful: number | null
        unvoted_only: boolean | null
        voted_before: string | null
      }
      everything_item_views: {
        item_ids: string[] | null
        viewers: number[] | null
      }
      everything_review_draft: {
        id: string | null
        item_id: string | null
        passage: string | null
        claim: string | null
        kind: string | null
        outcome: string | null
        note: string | null
        reasoning: string | null
        sources: Json | null
        status: string | null
        verdict: string | null
        note_id: string | null
        posted_as: string | null
        reviewed_by: string | null
        reviewed_at: string | null
        created_at: string | null
        context_paragraph: string | null
        post_url: string | null
        post_title: string | null
        creator: string | null
        creator_slug: string | null
        proposed_note: string | null
        proposed_sources: Json | null
        judge_reasoning: string | null
        reviewer_votes: Json | null
        review_note: string | null
        review_note_by: string | null
        review_note_at: string | null
        messages: Json | null
        earlier_versions: Json | null
        fields: Json | null
        sort_key: number[] | null
      }
      everything_review_field_row: {
        id: string | null
        on_x: string | null
        my_vote: string | null
        jim_vote: string | null
        nathan_vote: string | null
        rating: string | null
        p_helpful: number | null
        p_impactful: number | null
        helpful_votes: number | null
        somewhat_votes: number | null
        not_helpful_votes: number | null
        votes: number | null
        views: number | null
        creator: string | null
        creator_name: string | null
        creator_views: number | null
        creator_posts: number | null
        written: string | null
        published: string | null
        approval: string | null
        outcome: string | null
        kind: string | null
        on_site: string | null
        posted_as: string | null
        skipped: boolean | null
        leaderboard: string | null
        few_shot: boolean | null
        chat: string | null
        review_note: boolean | null
        note_length: number | null
        sources: number | null
        creator_x: string | null
        creator_x_handle: string | null
        creator_x_evidence: string | null
        x_time: string | null
        x_tweet_url: string | null
        source: string | null
        suggested_x: boolean | null
      }
      notewriter_field_row: {
        note_id: string | null
        written: string | null
        status: string | null
        writer: string | null
        views: number | null
        ratings: number | null
        picks: Json | null
        our_rating: string | null
        our_votes: number | null
        my_vote: string | null
        jim_vote: string | null
        nathan_vote: string | null
      }
      x_note_card: {
        note_id: string | null
        tweet_id: string | null
        note_text: string | null
        helpful_ratings: number | null
        somewhat_helpful_ratings: number | null
        not_helpful_ratings: number | null
        helpful_tags: Json | null
        not_helpful_tags: Json | null
        post_text: string | null
        author_handle: string | null
        author_name: string | null
        posted_at: string | null
        media: Json | null
        referenced_post: Json | null
        referenced_kind: string | null
        fields: Json | null
        sort_key: number[] | null
        twin_note_id: string | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
