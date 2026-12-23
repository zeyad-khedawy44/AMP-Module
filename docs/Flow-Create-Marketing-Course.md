# Flow: AMP – Create marketing course

This flow creates the Marketing & Recruitment course for an Academy run or a conference. It does this when someone requests the course in the AMP app.

- **Environment:** DT New.
- **Solution:** AMPModule. Build it as a solution cloud flow so it can use the environment variable directly.
- **Status:** created on 23 Dec 2026, turned **off**. It was built by `tools/dataverse/flow-create-marketing-course.mjs` (run it again to update the flow while it is off).
- **To turn it on:**
  1. Open the AMPModule solution in Power Automate.
  2. Set the two connection references to connections of the service account:
     - **AMP Dataverse (marketing course flow)**
     - **AMP Outlook (marketing course flow)**
  3. Turn the flow on.

## 1. What the app does before the flow runs

The card **Marketing and recruitment course** appears in two places:
- **Academy:** stage 4, after Go. Go also creates the assignment "Request the marketing and recruitment course".
- **Conference:** the Overview tab, at any stage.

When the user presses **Request course**, the app:

1. Checks the course name. The request is blocked when:
   - the name is longer than 50 characters (`cre75_actions.cre75_coursename` holds 50);
   - the name already exists in **Course Owners** (`cre75_courseowners`);
   - the name already exists in **Course Owners Recruitment** (`cre75_courseownersrecruitment`);
   - the name is already used by another program (`amp_program.amp_coursename`).

   The check ignores case and extra spaces. If a name is only very close to an existing one (for example "Power Apps" and "POWER-APPS"), the app warns but still allows the request.
2. Saves these columns on `amp_program`:

| Column | Logical name | Value |
|---|---|---|
| Marketing Course Name | `amp_coursename` | The name, trimmed, with single spaces |
| Marketing Lead Owner | `amp_coursemarketingownerid` | A system user |
| Recruitment Lead Owner | `amp_courserecruitmentownerid` | A system user |
| Course Job Family | `amp_coursejobfamily` | Free text; the app suggests the values already in their table |
| Marketing Course Requested On / By | `amp_courserequestedon`, `amp_courserequestedbyid` | Now / the current user |
| Marketing Course Error | `amp_courseerror` | Cleared |
| Marketing Course Status | `amp_coursestatus` | **Requested** |

Choice values for **Marketing Course Status** (`amp_coursestatus`):

| Label | Value |
|---|---|
| Not requested | 749320000 |
| Requested | 749320001 |
| Created | 749320002 |
| Failed | 749320003 |

The user can withdraw a request while it is still **Requested**. Withdrawing sets the status back to Not requested, so the flow must check the status again before it creates anything (step 2).

## 2. Trigger

- **Connector:** Dataverse.
- **Trigger:** When a row is added, modified or deleted.

| Setting | Value |
|---|---|
| Change type | Modified |
| Table name | Programs (`amp_program`) |
| Scope | Organization |
| Select columns | `amp_coursestatus` |
| Filter rows | `amp_coursestatus eq 749320001` |
| Run as (trigger setting) | Flow owner (the service account) |
| Concurrency control | On, degree of parallelism = **1** |

The concurrency of 1 is important. It stops two requests for the same name from passing the check at the same time.

The flow's own update (to Created or Failed) does not start it again, because the filter only matches Requested.

## 3. Steps

Put steps 2–7 in a scope named **Try**. Add a scope named **Catch**, set to run after Try **has failed** or **has timed out** (section 4).

**Step 1. Get the program again.**
- Action: Get a row by ID. Table: Programs. Row ID: the trigger's `amp_programid`.
- Expand: `amp_CourseMarketingOwnerId($select=internalemailaddress,fullname),amp_CourseRecruitmentOwnerId($select=internalemailaddress,fullname),owninguser($select=internalemailaddress,fullname),amp_CourseRequestedById($select=internalemailaddress,fullname)`.
- Check the navigation property names in the Dataverse connector's picker; the schema names can differ in case.

**Step 2. Make sure it is still requested.**
- Condition: `amp_coursestatus` equals 749320001.
- If not (the user withdrew it), terminate with status **Cancelled**. Change nothing.

**Step 3. Name checks** (repeat the app's checks; the server is the final authority).

| Compose | Expression |
|---|---|
| `CourseName` | `trim(outputs('Get_program')?['body/amp_coursename'])` |
| `NameForFilter` | `replace(outputs('CourseName'), '''', '''''')` (doubles any `'`) |

Then run these checks:

| Check | Action | Fails when | Error text |
|---|---|---|---|
| a | Condition: `length(outputs('CourseName'))` greater than 50 | true | `The course name is longer than 50 characters.` |
| b | List rows **Course Owners**, filter `cre75_name eq '@{outputs('NameForFilter')}'`, row count 1 | any row returned | `"<name>" already exists in Course Owners.` |
| c | List rows **Course Owners Recruitment**, same filter | any row returned | `"<name>" already exists in Course Owners Recruitment.` |
| d | List rows **Programs**, filter `amp_coursename eq '@{outputs('NameForFilter')}' and amp_programid ne @{triggerOutputs()?['body/amp_programid']}`, row count 1 | any row returned | `Another program already uses this course name.` |
| e | Check that the job family and both lead owners are filled in | any is empty | `The job family or a lead owner is missing.` |

Dataverse `eq` on text ignores case, so "PowerApps" also finds "POWERAPPS".

If any check fails:
1. Update the program: `amp_coursestatus` = 749320003 (Failed) and `amp_courseerror` = the error text.
2. Send the failure email (section 5) to the person who requested the course.
3. Terminate with status **Succeeded**. This is a handled validation result, not a flow error.

**Step 4. Create the marketing course.**
Action: Add a new row. Table: **Course Owners** (`cre75_courseowners`). Columns:

| Column | Value |
|---|---|
| Course Name (`cre75_name`) | `outputs('CourseName')` |
| Lead Owner (`cre75_LeadOwner`) | `systemusers(@{outputs('Get_program')?['body/_amp_coursemarketingownerid_value']})` |
| Region (`cre75_region`) | `outputs('Get_program')?['body/amp_country@OData.Community.Display.V1.FormattedValue']` (Egypt / KSA) |
| Entity (`cre75_entity`) | `outputs('Get_program')?['body/amp_entity@OData.Community.Display.V1.FormattedValue']` (Academy / Conference) |
| Date From (`cre75_datefrom`) | `coalesce(outputs('Get_program')?['body/amp_startdate'], utcNow())` |

Leave `cre75_id` empty. The course name is the identifier.

**Step 5. Create the recruitment course.**
Action: Add a new row. Table: **Course Owners Recruitment** (`cre75_courseownersrecruitment`). Columns:

| Column | Value |
|---|---|
| Course Name (`cre75_name`) | `outputs('CourseName')` |
| Lead Owner (`cre75_LeadOwner`) | `systemusers(@{outputs('Get_program')?['body/_amp_courserecruitmentownerid_value']})` |
| Job Family (`cre75_jobfamily`) | `outputs('Get_program')?['body/amp_coursejobfamily']` |

**Rollback:** add a Delete a row action on **Course Owners**, using the row id from step 4. Set it to run after step 5 **has failed**, so a half-created course is never left behind. Then fail the Try scope with a **Terminate** action (status Failed, message `The recruitment course could not be created; the marketing course was removed.`). The Catch scope then records the failure.

**Step 6. Link the program.**
Action: Update a row. Table: Programs. Columns:

| Column | Value |
|---|---|
| Marketing Course (`amp_marketingcourseid`) | `cre75_courseownerses(<id from step 4>)` |
| Recruitment Course (`amp_recruitmentcourseid`) | `cre75_courseownersrecruitments(<id from step 5>)` |
| Marketing Course Status | 749320002 (Created) |
| Marketing Course Created On (`amp_coursecreatedon`) | `utcNow()` |
| Marketing Course Error (`amp_courseerror`) | empty |

**Step 7. Send the "course created" email** (section 5).

## 4. Catch scope (unexpected errors)

1. Compose `ErrorText`: `first(filter(result('Try'), equals(item()?['status'], 'Failed')))?['error']?['message']`. Fall back to `The flow failed; see the flow run history.`
2. Update the program:
   - `amp_coursestatus` = 749320003 (Failed);
   - `amp_courseerror` = `ErrorText` (first 2,000 characters).
3. Send the failure email. As built, this step and step 2 are skipped when the program is already Created, so a failed "created" email alone does not mark the course as failed. Recipients:
   - the person who requested the course;
   - the program owner;
   - the addresses in `amp_CourseNotificationEmails`.

The user then sees the reason on the card and can press **Request again**.

## 5. Emails

- **Action:** Office 365 Outlook, "Send an email (V2)". As built, emails go from the mailbox of the Outlook connection's account.
- **Shared mailbox:** TODO(BIZ): when it is chosen, switch the three email actions to "Send an email from a shared mailbox (V2)".

**Recipients:**

| Field | Who |
|---|---|
| To | The marketing lead owner and the recruitment lead owner |
| Cc | The program owner; the person who requested the course; and the addresses in the environment variable **Marketing course notification emails** (`amp_CourseNotificationEmails`, separated by `;` or `,`) |

- For the environment variable, use `replace(parameters('Marketing course notification emails (amp_CourseNotificationEmails)'), ',', ';')`.
- The variable must always have a value: Power Automate refuses to save or run a flow whose environment variable is empty. In DT New it holds the tester's email for now (current value, not in the solution). TODO(BIZ): replace it with the real list at go-live.

**"Course created" email**

Subject:
`New course in Marketing & Recruitment: <course name>`

Body:
- Course name, in bold. State that this exact name must be used in Landingi forms and campaigns.
- Program: code and name (`amp_programcode`, `amp_name`); entity (Academy / Conference); country.
- Dates: start date and end date.
- Marketing lead owner; recruitment lead owner; job family.
- Requested by and requested on.
- Link to the AMP app: `https://apps.powerapps.com/play/e/9ce6fb09-5b63-e9f4-9185-b707b4b3425e/app/bf8b14e8-8fb0-4708-a6b7-829b93a64676`.

**"Course not created" email**

Subject:
`Course not created: <course name>`

Body:
- The error text.
- The program code and name.
- The line: "Open the program in AMP, correct the details on the Marketing and recruitment course card and request it again."

## 6. Access the accounts need

| Who | Needs |
|---|---|
| Flow service account | Create and read on Course Owners and Course Owners Recruitment; **delete** on Course Owners (for the rollback); read and write on `amp_program`; read on system users; Send As on the shared mailbox |
| AMP app users | **Read** on Course Owners, Course Owners Recruitment and Leads (`cre75_actions`), so the card can check names and show lead numbers. Without it the card still works, but the flow becomes the only name check and the lead numbers do not show. |

## 7. Notes and open points

- **Nothing in the Marketing & Recruitment tables is changed** by this work apart from the rows the flow creates. The two lookups (`amp_marketingcourseid`, `amp_recruitmentcourseid`) are columns on `amp_program`. Their relationships are hidden from the other team's forms. If a course row is deleted in their app, the lookup on the program is cleared.
- **Solution dependency:** the AMPModule solution now depends on the Course Owners tables of the RecruitmentEnhancement solution. Move both solutions together (DT New is the only environment today).
- **Unique keys** on `cre75_name` in their two tables would make duplicates impossible at the database level. They are not added; their owner must agree first. Before they can be added, two things in Course Owners Recruitment must be cleaned up:
  - "PowerApps" and "POWER APPS" are the same name;
  - the row "Course Name *" is junk.
- **Lead numbers** on the card come from `cre75_actions`, matched on `cre75_coursename` = the course name:
  - total leads;
  - Reached / Not Reached (`cre75_lastcallstatus`);
  - Booked (`cre75_booked`);
  - Enrolled (`cre75_isenrolled`).
- **Renaming a course** after it is created is not supported from AMP. A rename would break the Landingi and lead matching. Do it in both apps by agreement.
