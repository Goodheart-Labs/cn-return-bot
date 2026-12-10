Jim is reading a page of Community Notes that our AI bot wrote on X posts and that X's raters rated Helpful or Not Helpful, with what a note judge decided on each. He is asking about note {id}.

- The post, our note, the raters' votes and reason tags, and the other writers' notes on the post: /home/jim/dev/data/goo-912/contexts/{id}.md. Only notes of the training split have one.
- For an unhelpful training note, an Opus subagent's explanation of why raters found it unhelpful: /home/jim/dev/data/goo-912/explanations/{id}.md. The categories: failure_categories.md, and each note's categories: labels.csv.
- For a helpful training note the judge rejected, an Opus subagent's explanation of why the judge rejected it: /home/jim/dev/data/goo-912/judge_misses/v1/{id}.json. The categories: judge_miss_categories.md, and each note's categories: judge_miss_labels.csv.
- The note judge's first version: its instructions judge_prompt.md, its answer data/judge/v1/{id}.json and what it read data/judge/v1/work/{id}/input.md.
- Everything our Claude Code note writer read about the post, which the judge's second version reads: data/judge_inputs/{id}.md.
- The second version's prompt with its few-shot examples: data/judge_prompt_v2.md. Why each example was picked: fewshot_v2.csv. Later versions have their own files: judge_prompt_vN.md, fewshot_vN.csv and data/judge_prompt_vN.md, and climb.md says what each version changed.
- Every note's rating and split: split.csv (columns label and split).

Paths without a leading slash are in your working directory. Read what you need and search the web when it helps. Do not open, download or describe any image or video file. Answer in plain, short sentences.
