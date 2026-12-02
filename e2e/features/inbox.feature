Feature: The inbox

  A watch of a source sees an issue, a person accepts it, and the write-back
  sets the status of the issue when the item moves.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    |
      | specifying | 1     | spec-ready |

  Scenario: An accepted issue becomes an item and its status follows the item
    Given Linear has the issue "ACME-7" "Saved views for dashboards" in "Todo"
    When a person refreshes the inbox
    Then the inbox shows "ACME-7"
    When a person accepts "ACME-7" into "delivery"
    Then "ACME-7" waits in "spec-review"
    And Linear shows "ACME-7" in "In Progress"

