const axios = require("axios");
const getToken = require("./auth");

async function Log(stack, level, pkg, message) {
  try {
    const token = await getToken();

    const response = await axios.post(
      "http://20.207.122.201/evaluation-service/logs",
      {
        stack,
        level,
        package: pkg,
        message
      },
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    console.log(response.data);

  } catch (error) {
    console.log(error.response.data);
  }
}

module.exports = Log;