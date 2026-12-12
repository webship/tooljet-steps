@editor
Feature: Building and releasing an app
  A builder creates an app, drags components onto its page, sets their properties and events, adds a page, saves the
  version and releases it; the released app does what was built. The app is removed at the end of the scenario.

  Scenario: A builder builds a page and releases it
    Given I am a logged in user with the "builder" user
    When I create the app "Webship test build"
    And I add the "Input" component to the page
    And I name the component "NameInput"
    And I set the "Label" property to "Your name"
    Then the "Label" property should be "Your name"
    And the canvas should show "Your name"
    When I add the "Button" component to the page
    And I name the component "HelloButton"
    And I set the "Label" property to "Greet"
    And I make the "On click" event show the success message "Hi {{components.NameInput.value}}"
    And I add the "Text" component to the page
    And I set the "Text" property to "Name: {{components.NameInput.value}}"
    Then the page should have the component "NameInput"
    And the page should have the component "HelloButton"
    When I add the page "Help" to the app
    Then the app should have the page "Help"
    When I save the version "v1"
    And I release the version "v1"
    Then the version "v1" should be released
    When I open the released app
    And I fill in the app field "Your name" with "Webship"
    And I press the app button "Greet"
    Then the app should show the message "Hi Webship"
    And the app should show the text "Name: Webship"

  Scenario: A builder deletes a component
    Given I am a logged in user with the "builder" user
    When I create the app "Webship test delete"
    And I add the "Button" component to the page
    And I name the component "ExtraButton"
    Then the page should have the component "ExtraButton"
    When I delete the component "ExtraButton"
    Then the page should not have the component "ExtraButton"
