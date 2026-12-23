// Creates (or updates) the cloud flow "AMP – Create marketing course" in the AMPModule solution, turned OFF.
// Spec: docs/Flow-Create-Marketing-Course.md. Nothing is published; the flow stays a draft until someone
// sets its two connections (service account) in Power Automate and turns it on.
//   node flow-create-marketing-course.mjs            -> create / update
//   node flow-create-marketing-course.mjs --dry-run  -> print the definition only
import { api } from "./dv.mjs";

const DRY = process.argv.includes("--dry-run");
const SOL = { "MSCRM.SolutionUniqueName": "AMPModule" };
const FLOW_NAME = "AMP – Create marketing course";
const CR_DV = "amp_sharedcommondataserviceforapps_course";
const CR_MAIL = "amp_sharedoffice365_course";
const ENV_PARAM = "Marketing course notification emails (amp_CourseNotificationEmails)";
const APP_URL = "https://apps.powerapps.com/play/e/9ce6fb09-5b63-e9f4-9185-b707b4b3425e/app/bf8b14e8-8fb0-4708-a6b7-829b93a64676";
const S = { notRequested: 749320000, requested: 749320001, created: 749320002, failed: 749320003 }; // amp_coursestatus

// ---- helpers ------------------------------------------------------------------------
const dv = (operationId, parameters, runAfter = {}, extra = {}) => ({
  type: "OpenApiConnection", runAfter,
  inputs: { host: { apiId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps", connectionName: "shared_commondataserviceforapps", operationId }, parameters, authentication: "@parameters('$authentication')" },
  ...extra,
});
const mail = (to, cc, subject, body, runAfter) => ({
  type: "OpenApiConnection", runAfter,
  inputs: {
    host: { apiId: "/providers/Microsoft.PowerApps/apis/shared_office365", connectionName: "shared_office365", operationId: "SendEmailV2" },
    parameters: { "emailMessage/To": to, ...(cc ? { "emailMessage/Cc": cc } : {}), "emailMessage/Subject": subject, "emailMessage/Body": body, "emailMessage/Importance": "Normal" },
    authentication: "@parameters('$authentication')",
  },
});
const ok = (name) => ({ [name]: ["Succeeded"] });
const compose = (inputs, runAfter) => ({ type: "Compose", inputs, runAfter });
const FV = "@OData.Community.Display.V1.FormattedValue";
const P = (col) => `outputs('Get_program')?['body/${col}']`;
const PID = "triggerOutputs()?['body/amp_programid']";
const NAME = "outputs('Course_name')";
const esc = `replace(${NAME},'''','''''')`;
const updateProgram = (items, runAfter) => dv("UpdateRecord", { entityName: "amp_programs", recordId: `@${PID}`, ...items }, runAfter);
const failProgram = (errExpr, runAfter) => updateProgram({ "item/amp_coursestatus": S.failed, "item/amp_courseerror": `@{take(${errExpr}, 2000)}` }, runAfter);

const row = (label, expr) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${label}</td><td style="padding:4px 0"><b>@{${expr}}</b></td></tr>`;
const details = [
  row("Course name", NAME),
  row("Program", `concat(${P("amp_programcode")}, ' · ', ${P("amp_name")})`),
  row("Entity", `coalesce(${P(`amp_entity${FV}`)}, '')`),
  row("Country", `coalesce(${P(`amp_country${FV}`)}, '')`),
  row("Dates", `concat(coalesce(${P("amp_startdate")}, '—'), ' to ', coalesce(${P("amp_enddate")}, '—'))`),
  row("Marketing lead owner", `coalesce(${P(`_amp_coursemarketingownerid_value${FV}`)}, '')`),
  row("Recruitment lead owner", `coalesce(${P(`_amp_courserecruitmentownerid_value${FV}`)}, '')`),
  row("Job family", `coalesce(${P("amp_coursejobfamily")}, '')`),
  row("Requested by", `concat(coalesce(${P(`_amp_courserequestedbyid_value${FV}`)}, ''), ' on ', coalesce(${P("amp_courserequestedon")}, ''))`),
].join("");
const createdBody = `<p>A new course was created in Marketing &amp; Recruitment, in Course Owners and in Course Owners Recruitment.</p>
<p>Use this exact course name in Landingi forms and every campaign, so the leads are matched to it: <b>@{${NAME}}</b></p>
<table>${details}</table>
<p><a href="${APP_URL}">Open AMP</a></p>`;
const failedBody = (errExpr) => `<p>The course <b>@{${NAME}}</b> was not created in Marketing &amp; Recruitment.</p>
<p>Reason: @{${errExpr}}</p>
<p>Program: @{concat(${P("amp_programcode")}, ' · ', ${P("amp_name")})}</p>
<p>Open the program in AMP, correct the details on the Marketing and recruitment course card and request it again.</p>
<p><a href="${APP_URL}">Open AMP</a></p>`;

// ---- Try scope -----------------------------------------------------------------------
const VALIDATION = `if(greater(length(${NAME}), 50), 'The course name is longer than 50 characters.',
 if(greater(length(body('List_marketing_courses')?['value']), 0), concat('"', ${NAME}, '" already exists in Course Owners.'),
 if(greater(length(body('List_recruitment_courses')?['value']), 0), concat('"', ${NAME}, '" already exists in Course Owners Recruitment.'),
 if(greater(length(body('List_other_programs')?['value']), 0), concat('Another program already uses the course name "', ${NAME}, '".'),
 if(or(empty(${NAME}), empty(${P("amp_coursejobfamily")}), empty(${P("_amp_coursemarketingownerid_value")}), empty(${P("_amp_courserecruitmentownerid_value")})), 'The course name, job family or a lead owner is missing.', '')))))`.replace(/\n/g, "");

const created = {
  Create_marketing_course: dv("CreateRecord", {
    entityName: "cre75_courseownerses",
    "item/cre75_name": `@${NAME}`,
    "item/cre75_LeadOwner@odata.bind": `/systemusers(@{${P("_amp_coursemarketingownerid_value")}})`,
    "item/cre75_region": `@coalesce(${P(`amp_country${FV}`)}, '')`,
    "item/cre75_entity": `@coalesce(${P(`amp_entity${FV}`)}, '')`,
    "item/cre75_datefrom": `@coalesce(${P("amp_startdate")}, utcNow())`,
  }),
  Create_recruitment_course: dv("CreateRecord", {
    entityName: "cre75_courseownersrecruitments",
    "item/cre75_name": `@${NAME}`,
    "item/cre75_LeadOwner@odata.bind": `/systemusers(@{${P("_amp_courserecruitmentownerid_value")}})`,
    "item/cre75_jobfamily": `@${P("amp_coursejobfamily")}`,
  }, ok("Create_marketing_course")),
  // Rollback: never leave a half-created course behind.
  Undo_marketing_course: dv("DeleteRecord", { entityName: "cre75_courseownerses", recordId: "@outputs('Create_marketing_course')?['body/cre75_courseownersid']" },
    { Create_recruitment_course: ["Failed", "TimedOut"] }),
  Record_rollback_failure: failProgram("'The recruitment course could not be created, so the marketing course was removed. See the flow run history.'",
    { Undo_marketing_course: ["Succeeded", "Failed"] }),
  Email_rollback_failure: mail("@{outputs('Requester_email')}", "@{outputs('Cc_list')}", `Course not created: @{${NAME}}`,
    failedBody("'The recruitment course could not be created, so the marketing course was removed.'"), ok("Record_rollback_failure")),
  Stop_after_rollback: { type: "Terminate", inputs: { runStatus: "Failed", runError: { code: "RecruitmentCourseFailed", message: "The recruitment course could not be created; the marketing course was removed." } }, runAfter: { Email_rollback_failure: ["Succeeded", "Failed"] } },
  Link_program: updateProgram({
    "item/amp_marketingcourseid@odata.bind": "/cre75_courseownerses(@{outputs('Create_marketing_course')?['body/cre75_courseownersid']})",
    "item/amp_recruitmentcourseid@odata.bind": "/cre75_courseownersrecruitments(@{outputs('Create_recruitment_course')?['body/cre75_courseownersrecruitmentid']})",
    "item/amp_coursestatus": S.created,
    "item/amp_coursecreatedon": "@utcNow()",
    "item/amp_courseerror": "",
  }, ok("Create_recruitment_course")),
  Email_created: mail(`@{${P("amp_coursemarketingownerid/internalemailaddress")}};@{${P("amp_courserecruitmentownerid/internalemailaddress")}}`,
    "@{outputs('Cc_list')}", `New course in Marketing & Recruitment: @{${NAME}}`, createdBody, ok("Link_program")),
};

const invalid = {
  Record_validation_failure: failProgram("outputs('Validation_error')"),
  Email_validation_failure: mail("@{outputs('Requester_email')}", "", `Course not created: @{${NAME}}`, failedBody("outputs('Validation_error')"), ok("Record_validation_failure")),
  Stop_handled: { type: "Terminate", inputs: { runStatus: "Succeeded" }, runAfter: { Email_validation_failure: ["Succeeded", "Failed"] } },
};

const tryActions = {
  Get_program: dv("GetItem", {
    entityName: "amp_programs", recordId: `@${PID}`,
    $expand: "amp_coursemarketingownerid($select=internalemailaddress,fullname),amp_courserecruitmentownerid($select=internalemailaddress,fullname),amp_courserequestedbyid($select=internalemailaddress,fullname),owninguser($select=internalemailaddress,fullname)",
  }),
  Still_requested: {
    type: "If", runAfter: ok("Get_program"),
    expression: { equals: [`@${P("amp_coursestatus")}`, S.requested] },
    actions: {},
    else: { actions: { Stop_withdrawn: { type: "Terminate", inputs: { runStatus: "Cancelled" }, runAfter: {} } } },
  },
  Course_name: compose(`@trim(coalesce(${P("amp_coursename")}, ''))`, ok("Still_requested")),
  Requester_email: compose(`@coalesce(${P("amp_courserequestedbyid/internalemailaddress")}, ${P("owninguser/internalemailaddress")}, '')`, ok("Course_name")),
  Cc_candidates: {
    type: "Query", runAfter: ok("Requester_email"),
    inputs: {
      from: `@split(concat(coalesce(${P("owninguser/internalemailaddress")}, ''), ';', outputs('Requester_email'), ';', replace(coalesce(parameters('${ENV_PARAM}'), ''), ',', ';')), ';')`,
      where: "@not(empty(trim(item())))",
    },
  },
  Cc_list: compose("@join(union(body('Cc_candidates'), body('Cc_candidates')), ';')", ok("Cc_candidates")),
  List_marketing_courses: dv("ListRecords", { entityName: "cre75_courseownerses", $select: "cre75_name", $filter: `cre75_name eq '@{${esc}}'`, $top: 1 }, ok("Cc_list")),
  List_recruitment_courses: dv("ListRecords", { entityName: "cre75_courseownersrecruitments", $select: "cre75_name", $filter: `cre75_name eq '@{${esc}}'`, $top: 1 }, ok("Cc_list")),
  List_other_programs: dv("ListRecords", { entityName: "amp_programs", $select: "amp_programcode", $filter: `amp_coursename eq '@{${esc}}' and amp_programid ne @{${PID}}`, $top: 1 }, ok("Cc_list")),
  Validation_error: compose(`@${VALIDATION}`, { List_marketing_courses: ["Succeeded"], List_recruitment_courses: ["Succeeded"], List_other_programs: ["Succeeded"] }),
  Name_is_valid: {
    type: "If", runAfter: ok("Validation_error"),
    expression: { equals: ["@outputs('Validation_error')", ""] },
    actions: created,
    else: { actions: invalid },
  },
};

// ---- Catch scope (unexpected errors) -------------------------------------------------
const catchActions = {
  Failed_steps: { type: "Query", runAfter: {}, inputs: { from: "@result('Try')", where: "@equals(item()?['status'], 'Failed')" } },
  Error_text: compose("@coalesce(first(body('Failed_steps'))?['error']?['message'], 'The flow failed; see the flow run history.')", ok("Failed_steps")),
  Get_program_for_email: dv("GetItem", {
    entityName: "amp_programs", recordId: `@${PID}`,
    $select: "amp_coursename,amp_programcode,amp_name,amp_coursestatus",
    $expand: "amp_courserequestedbyid($select=internalemailaddress),owninguser($select=internalemailaddress)",
  }, ok("Error_text")),
  // Only record a failure when the course was not created (for example, the 'created' email alone failed).
  Not_created: {
    type: "If", runAfter: ok("Get_program_for_email"),
    expression: { not: { equals: ["@outputs('Get_program_for_email')?['body/amp_coursestatus']", S.created] } },
    actions: {
      Record_error: updateProgram({ "item/amp_coursestatus": S.failed, "item/amp_courseerror": "@{take(string(outputs('Error_text')), 2000)}" }),
      Email_error: mail(
        "@{coalesce(outputs('Get_program_for_email')?['body/amp_courserequestedbyid/internalemailaddress'], outputs('Get_program_for_email')?['body/owninguser/internalemailaddress'])}",
        `@{replace(coalesce(parameters('${ENV_PARAM}'), ''), ',', ';')}`,
        "Course not created: @{outputs('Get_program_for_email')?['body/amp_coursename']}",
        `<p>The course <b>@{outputs('Get_program_for_email')?['body/amp_coursename']}</b> was not created in Marketing &amp; Recruitment.</p>
    <p>Reason: @{outputs('Error_text')}</p>
    <p>Program: @{outputs('Get_program_for_email')?['body/amp_programcode']} · @{outputs('Get_program_for_email')?['body/amp_name']}</p>
    <p>Open the program in AMP, correct the details on the Marketing and recruitment course card and request it again.</p>
    <p><a href="${APP_URL}">Open AMP</a></p>`, ok("Record_error")),
    },
    else: { actions: {} },
  },
};

const definition = {
  $schema: "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
  contentVersion: "1.0.0.0",
  parameters: {
    $connections: { defaultValue: {}, type: "Object" },
    $authentication: { defaultValue: {}, type: "SecureObject" },
    [ENV_PARAM]: { defaultValue: "", type: "String", metadata: { schemaName: "amp_CourseNotificationEmails", description: "Emails told when a marketing course is created or fails." } },
  },
  triggers: {
    When_a_course_is_requested: {
      type: "OpenApiConnectionWebhook",
      inputs: {
        host: { apiId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps", connectionName: "shared_commondataserviceforapps", operationId: "SubscribeWebhookTrigger" },
        parameters: {
          "subscriptionRequest/message": 3, // Modified
          "subscriptionRequest/entityname": "amp_program",
          "subscriptionRequest/scope": 4, // Organization
          "subscriptionRequest/filteringattributes": "amp_coursestatus",
          "subscriptionRequest/filterexpression": `amp_coursestatus eq ${S.requested}`,
        },
        authentication: "@parameters('$authentication')",
      },
      runtimeConfiguration: { concurrency: { runs: 1 } }, // one at a time, so two requests cannot take the same name
    },
  },
  actions: {
    Try: { type: "Scope", actions: tryActions, runAfter: {} },
    Catch: { type: "Scope", actions: catchActions, runAfter: { Try: ["Failed", "TimedOut"] } },
  },
  outputs: {},
};

const clientdata = {
  properties: {
    connectionReferences: {
      shared_commondataserviceforapps: { runtimeSource: "embedded", connection: { connectionReferenceLogicalName: CR_DV }, api: { name: "shared_commondataserviceforapps" } },
      shared_office365: { runtimeSource: "embedded", connection: { connectionReferenceLogicalName: CR_MAIL }, api: { name: "shared_office365" } },
    },
    definition,
  },
  schemaVersion: "1.0.0.0",
};

if (DRY) { console.log(JSON.stringify(clientdata, null, 1)); process.exit(0); }

// ---- connection references (no connection set; the flow owner picks it) --------------
for (const [ln, display, api_] of [[CR_DV, "AMP Dataverse (marketing course flow)", "shared_commondataserviceforapps"], [CR_MAIL, "AMP Outlook (marketing course flow)", "shared_office365"]]) {
  const have = await api("GET", `connectionreferences?$select=connectionreferenceid&$filter=connectionreferencelogicalname eq '${ln}'`);
  if (have.value.length) { console.log("= connection reference", ln); continue; }
  await api("POST", "connectionreferences", { connectionreferencelogicalname: ln, connectionreferencedisplayname: display, connectorid: `/providers/Microsoft.PowerApps/apis/${api_}`, description: "Used by the AMP – Create marketing course flow." }, SOL);
  console.log("+ connection reference", ln);
}

// ---- the flow (Off) ------------------------------------------------------------------
const existing = await api("GET", `workflows?$select=workflowid,statecode&$filter=category eq 5 and name eq '${FLOW_NAME.replace(/'/g, "''")}'`);
const body = {
  name: FLOW_NAME, category: 5, type: 1, primaryentity: "none",
  description: "Creates the Marketing & Recruitment course (Course Owners + Course Owners Recruitment) when a program's Marketing Course Status becomes Requested. Spec: docs/Flow-Create-Marketing-Course.md in the AMP-Module repo.",
  clientdata: JSON.stringify(clientdata),
};
if (existing.value.length) {
  const w = existing.value[0];
  if (w.statecode !== 0) { console.log("The flow is on; turn it off before updating it from here."); process.exit(1); }
  await api("PATCH", `workflows(${w.workflowid})`, body, SOL);
  console.log("~ flow updated (off)", w.workflowid);
} else {
  const r = await api("POST", "workflows", { ...body, statecode: 0, statuscode: 1 }, { ...SOL, Prefer: "return=representation" });
  console.log("+ flow created (off)", r?.workflowid ?? "");
}
