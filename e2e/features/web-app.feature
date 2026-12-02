@ui
Feature: The web app drives a delivery

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    |
      | specifying | 1     | spec-ready |
      | building   | 1     | built      |
      | reviewing  | 1     | reviewed   |

  Scenario: A person approves the spec on the item page, and the item reaches code review
    Given the item "DEMO-6" in "ready"
    Then "DEMO-6" waits in "spec-review"
    Given a person opens "DEMO-6" in the web app
    When the person clicks "Approve the spec and build"
    Then "DEMO-6" waits in "code-review"
    And the web app shows "DEMO-6" in "Code review"
